#import <AVFoundation/AVFoundation.h>
#include "BlackmagicRawAPI.h"
#include "R3DSDK.h"
#include <dlfcn.h>
#include <atomic>
#include <cmath>
#include <fstream>
#include <functional>
#include <memory>
#include <stdexcept>
#include <vector>

// Development helper. Vendor headers/runtimes stay outside the repository and installer.
static void require(bool valid) { if (!valid) throw std::runtime_error("vendor RAW evidence failed"); }
static void ok(HRESULT result) { require(result == S_OK); }
struct Facts {
    uint64_t frames = 0, samples = 0;
    uint32_t width = 0, height = 0, channels = 0, rate = 0;
    int numerator = 0, denominator = 1;
    double fps() const { return double(numerator) / denominator; }
    double end() const { return frames / fps(); }
    double duration() const { return std::max(end(), samples ? double(samples) / rate : 0); }
    void validate() const {
        require(frames > 0 && frames <= 180000 && width > 0 && height > 0 && width <= 1920 && height <= 1080);
        require(numerator > 0 && denominator > 0 && fps() <= 240);
        require(std::isfinite(duration()) && duration() > 0 && duration() <= 3600);
        require((samples == 0 && channels == 0) || (samples > 0 && channels > 0 && channels <= 8 && rate >= 8000 && rate <= 192000));
        require(samples <= (128 * 1024 * 1024 - 44) / (std::max(uint32_t(1), channels) * 2));
    }
    void frameRate(float value) {
        require(std::isfinite(value) && value > 0 && value <= 240);
        // The SDK exposes float CFR. Accept only an unambiguous integer or standard NTSC rate.
        for (int denominatorCandidate : {1, 1001}) {
            int n = int(std::round(double(value) * denominatorCandidate));
            if (n > 0 && std::abs(double(value) - double(n) / denominatorCandidate) < 0.0001 &&
                (denominatorCandidate == 1 || n % 1000 == 0)) {
                numerator = n; denominator = denominatorCandidate; return;
            }
        }
        throw std::runtime_error("unsupported RAW frame rate");
    }
    void print(bool probe) const {
        NSMutableArray *times = [NSMutableArray array];
        for (uint64_t i = 0; i < (probe ? 1 : frames); ++i) [times addObject:@(i / fps())];
        NSArray *audio = samples ? @[@{@"start":@0, @"end":@(double(samples) / rate), @"channels":@(channels), @"rate":@(rate)}] : @[];
        NSData *json = [NSJSONSerialization dataWithJSONObject:@{@"duration":@(duration()), @"end":@(end()), @"times":times, @"audio":audio,
            @"width":@((width + 1) & ~1U), @"height":@((height + 1) & ~1U), @"lastTime":@((frames - 1) / fps())} options:0 error:nil];
        require(json != nil); fwrite(json.bytes, 1, json.length, stdout);
    }
};

struct Writer {
    AVAssetWriter *writer;
    AVAssetWriterInput *input;
    AVAssetWriterInputPixelBufferAdaptor *pixels;
    Facts facts;
    Writer(NSString *folder, Facts f) : facts(f) {
        NSURL *url = [NSURL fileURLWithPath:[folder stringByAppendingPathComponent:@"video.mp4"]];
        writer = [[AVAssetWriter alloc] initWithURL:url fileType:AVFileTypeMPEG4 error:nil];
        input = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo outputSettings:@{
            AVVideoCodecKey:AVVideoCodecTypeH264, AVVideoWidthKey:@((f.width + 1) & ~1U), AVVideoHeightKey:@((f.height + 1) & ~1U),
            AVVideoCompressionPropertiesKey:@{AVVideoAverageBitRateKey:@4000000, AVVideoAllowFrameReorderingKey:@NO,
                AVVideoExpectedSourceFrameRateKey:@(f.fps())}}];
        input.mediaTimeScale = f.numerator;
        pixels = [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:input sourcePixelBufferAttributes:@{
            (NSString *)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA),
            (NSString *)kCVPixelBufferWidthKey:@((f.width + 1) & ~1U), (NSString *)kCVPixelBufferHeightKey:@((f.height + 1) & ~1U)}];
        require(writer && [writer canAddInput:input]); [writer addInput:input];
        require([writer startWriting]); [writer startSessionAtSourceTime:kCMTimeZero];
    }
    void append(const void *data, size_t bytes, uint64_t index) {
        require(bytes >= size_t(facts.width) * facts.height * 4);
        while (!input.readyForMoreMediaData) { require(writer.status == AVAssetWriterStatusWriting); [NSThread sleepForTimeInterval:0.002]; }
        CVPixelBufferRef buffer = nullptr;
        require(CVPixelBufferPoolCreatePixelBuffer(nullptr, pixels.pixelBufferPool, &buffer) == kCVReturnSuccess);
        CVPixelBufferLockBaseAddress(buffer, 0);
        auto *target = (uint8_t *)CVPixelBufferGetBaseAddress(buffer);
        // H.264 needs even dimensions. Preserve every source pixel and pad at most one black row/column.
        memset(target, 0, CVPixelBufferGetBytesPerRow(buffer) * CVPixelBufferGetHeight(buffer));
        for (size_t y = 0; y < facts.height; ++y)
            memcpy(target + y * CVPixelBufferGetBytesPerRow(buffer), (const uint8_t *)data + y * facts.width * 4, facts.width * 4);
        CVPixelBufferUnlockBaseAddress(buffer, 0);
        CMVideoFormatDescriptionRef format = nullptr; CMSampleBufferRef sample = nullptr;
        require(CMVideoFormatDescriptionCreateForImageBuffer(nullptr, buffer, &format) == noErr);
        CMSampleTimingInfo timing = {CMTimeMake(facts.denominator, facts.numerator), CMTimeMake(index * facts.denominator, facts.numerator), kCMTimeInvalid};
        OSStatus status = CMSampleBufferCreateReadyWithImageBuffer(nullptr, buffer, format, &timing, &sample);
        CFRelease(format); CVPixelBufferRelease(buffer); require(status == noErr);
        BOOL appended = [input appendSampleBuffer:sample]; CFRelease(sample); require(appended);
    }
    void finish() {
        [writer endSessionAtSourceTime:CMTimeMake(facts.frames * facts.denominator, facts.numerator)];
        [input markAsFinished];
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        [writer finishWritingWithCompletionHandler:^{ dispatch_semaphore_signal(done); }];
        require(dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC)) == 0);
        require(writer.status == AVAssetWriterStatusCompleted);
    }
};

static void little(std::ofstream &file, uint32_t value, int bytes) {
    for (int i = 0; i < bytes; ++i) file.put(char(value >> (8 * i)));
}
static void audioFile(NSString *folder, Facts f, int stride, bool bigEndian,
                      const std::function<void(uint64_t, uint32_t, void *, uint32_t)> &read) {
    if (!f.samples) return;
    std::ofstream out([[folder stringByAppendingPathComponent:@"audio-0.wav"] fileSystemRepresentation], std::ios::binary);
    uint32_t bytes = uint32_t(f.samples * f.channels * 2);
    out.write("RIFF", 4); little(out, bytes + 36, 4); out.write("WAVEfmt ", 8); little(out, 16, 4);
    little(out, 1, 2); little(out, f.channels, 2); little(out, f.rate, 4); little(out, f.rate * f.channels * 2, 4);
    little(out, f.channels * 2, 2); little(out, 16, 2); out.write("data", 4); little(out, bytes, 4);
    void *buffer = nullptr; require(posix_memalign(&buffer, 512, 4096 * f.channels * stride) == 0);
    std::unique_ptr<void, decltype(&free)> storage(buffer, free);
    for (uint64_t offset = 0; offset < f.samples;) {
        uint32_t count = uint32_t(std::min(uint64_t(4096), f.samples - offset));
        read(offset, count, buffer, count * f.channels * stride);
        const auto *p = (const uint8_t *)buffer;
        for (size_t i = 0; i < size_t(count) * f.channels; ++i) {
            if (bigEndian) { out.put(p[i * stride + 1]); out.put(p[i * stride]); }
            else { out.put(p[i * stride + stride - 2]); out.put(p[i * stride + stride - 1]); }
        }
        offset += count; require(out.good());
    }
}

struct Callback : IBlackmagicRawCallback {
    std::atomic<ULONG> refs{1}; std::atomic<bool> done{false}, failed{false};
    Writer *writer = nullptr; uint64_t index = 0; Facts facts; bool eighth = false;
    HRESULT QueryInterface(REFIID, LPVOID *out) override { if (out) *out = nullptr; return E_NOINTERFACE; }
    ULONG AddRef() override { return ++refs; }
    ULONG Release() override { auto n = --refs; if (!n) delete this; return n; }
    void ReadComplete(IBlackmagicRawJob*, HRESULT result, IBlackmagicRawFrame *frame) override {
        try {
            ok(result); uint64_t actual; ok(frame->GetFrameIndex(&actual)); require(actual == index);
            ok(frame->SetResolutionScale(eighth ? blackmagicRawResolutionScaleEighth : blackmagicRawResolutionScaleQuarter));
            ok(frame->SetResourceFormat(blackmagicRawResourceFormatBGRAU8));
            IBlackmagicRawJob *job = nullptr; ok(frame->CreateJobDecodeAndProcessFrame(nullptr, nullptr, &job));
            HRESULT submitted = job->Submit(); job->Release(); ok(submitted);
        } catch (...) { failed = true; done = true; }
    }
    void ProcessComplete(IBlackmagicRawJob*, HRESULT result, IBlackmagicRawProcessedImage *image) override {
        try {
            ok(result); uint32_t w, h, size; void *data;
            BlackmagicRawResourceType type; BlackmagicRawResourceFormat format;
            ok(image->GetResourceType(&type)); ok(image->GetResourceFormat(&format));
            require(type == blackmagicRawResourceTypeBufferCPU && format == blackmagicRawResourceFormatBGRAU8);
            ok(image->GetWidth(&w)); ok(image->GetHeight(&h)); ok(image->GetResourceSizeBytes(&size)); ok(image->GetResource(&data));
            require(w == facts.width && h == facts.height && data && size >= size_t(w) * h * 4);
            if (writer) writer->append(data, size, index);
        } catch (...) { failed = true; }
        done = true;
    }
    void DecodeComplete(IBlackmagicRawJob*, HRESULT result) override { if (result != S_OK) { failed = true; done = true; } }
    void ReadAudioComplete(IBlackmagicRawJob*, HRESULT, IBlackmagicRawAudioBuffer*) override {}
    void TrimProgress(IBlackmagicRawJob*, float) override {} void TrimComplete(IBlackmagicRawJob*, HRESULT) override {}
    void SidecarMetadataParseWarning(IBlackmagicRawClip*, BRawStr, uint32_t, BRawStr) override { failed = true; }
    void SidecarMetadataParseError(IBlackmagicRawClip*, BRawStr, uint32_t, BRawStr) override { failed = true; }
    void PreparePipelineComplete(void*, HRESULT) override {}
};

static Facts braw(const char *runtime, const char *source, NSString *folder, bool probe) {
    void *library = dlopen(runtime, RTLD_NOW); require(library);
    auto create = (IBlackmagicRawFactory *(*)())dlsym(library, "CreateBlackmagicRawFactoryInstance"); require(create);
    auto *factory = create(); require(factory); IBlackmagicRaw *codec = nullptr; ok(factory->CreateCodec(&codec));
    auto *callback = new Callback; ok(codec->SetCallback(callback));
    CFStringRef filename = CFStringCreateWithFileSystemRepresentation(nullptr, source);
    IBlackmagicRawClip *clip = nullptr; HRESULT opened = codec->OpenClip(filename, &clip); CFRelease(filename); ok(opened);
    bool sidecar = false; uint32_t cards = 0;
    ok(clip->GetSidecarFileAttached(&sidecar)); ok(clip->GetMulticardFileCount(&cards)); require(!sidecar && cards <= 1);
    IBlackmagicRawClipMultiVideo *multi = nullptr;
    HRESULT multiResult = clip->QueryInterface(IID_IBlackmagicRawClipMultiVideo, (void **)&multi);
    if (multiResult == S_OK) { uint32_t count; ok(multi->GetVideoTrackCount(&count)); multi->Release(); require(count == 1); }
    else require(multiResult == E_NOINTERFACE);
    Facts f; float fps; ok(clip->GetFrameCount(&f.frames)); ok(clip->GetFrameRate(&fps)); f.frameRate(fps);
    ok(clip->GetWidth(&f.width)); ok(clip->GetHeight(&f.height));
    int scale = f.width / 4 > 1920 || f.height / 4 > 1080 ? 8 : 4; callback->eighth = scale == 8;
    require(f.width % scale == 0 && f.height % scale == 0); f.width /= scale; f.height /= scale;
    IBlackmagicRawClipAudio *audio = nullptr;
    HRESULT audioResult = clip->QueryInterface(IID_IBlackmagicRawClipAudio, (void **)&audio);
    uint32_t bits = 0;
    if (audioResult == S_OK) {
        BlackmagicRawAudioFormat format; ok(audio->GetAudioSampleCount(&f.samples));
        if (f.samples) {
            ok(audio->GetAudioFormat(&format)); require(format == blackmagicRawAudioFormatPCMLittleEndian);
            ok(audio->GetAudioBitDepth(&bits)); require(bits == 16 || bits == 24 || bits == 32);
            ok(audio->GetAudioChannelCount(&f.channels)); ok(audio->GetAudioSampleRate(&f.rate));
        }
    } else require(audioResult == E_NOINTERFACE);
    f.validate(); callback->facts = f;
    if (probe && f.samples) {
        uint8_t bytes[32]; uint32_t count = 0, read = 0;
        ok(audio->GetAudioSamples(0, bytes, f.channels * bits / 8, 1, &count, &read)); require(count == 1 && read == f.channels * bits / 8);
    }
    std::unique_ptr<Writer> writer;
    if (!probe) { writer = std::make_unique<Writer>(folder, f); callback->writer = writer.get(); }
    for (uint64_t i = 0; i < (probe ? 1 : f.frames); ++i) {
        callback->index = i; callback->done = false;
        IBlackmagicRawJob *job = nullptr; ok(clip->CreateJobReadFrame(i, &job));
        HRESULT submitted = job->Submit(); job->Release(); ok(submitted); ok(codec->FlushJobs());
        require(callback->done && !callback->failed);
    }
    if (!probe) {
        writer->finish();
        audioFile(folder, f, bits / 8, false, [&](uint64_t offset, uint32_t count, void *buffer, uint32_t bytes) {
            uint32_t read = 0, actual = 0; ok(audio->GetAudioSamples(offset, buffer, bytes, count, &read, &actual)); require(read == count && actual == bytes);
        });
    }
    if (audio) audio->Release(); clip->Release(); ok(codec->SetCallback(nullptr)); codec->Release(); callback->Release(); factory->Release();
    return f;
}

static Facts red(const char *runtime, const char *source, NSString *folder, bool probe) {
    require(R3DSDK::InitializeSdk(runtime, OPTION_RED_NONE) == R3DSDK::ISInitializeOK);
    Facts f;
    {
        R3DSDK::Clip clip(source);
        require(clip.Status() == R3DSDK::LSClipLoaded && clip.VideoTrackCount() == 1 && !clip.RmdSidecarPresent());
        // A one-file digest cannot bind additional camera chunks, external audio or LUTs.
        require(clip.FileListCount() == 1);
        f.frames = clip.VideoFrameCount(); f.frameRate(clip.VideoAudioFramerate());
        int scale = clip.Width() / 4 > 1920 || clip.Height() / 4 > 1080 ? 8 : 4;
        f.width = uint32_t(clip.Width() / scale); f.height = uint32_t(clip.Height() / scale);
        require(clip.Width() % scale == 0 && clip.Height() % scale == 0);
        f.samples = clip.AudioSampleCount(); f.channels = uint32_t(clip.AudioChannelCount());
        if (f.samples) f.rate = clip.MetadataItemAsInt(R3DSDK::RMD_SAMPLERATE);
        f.validate();
        if (probe && f.samples) {
            alignas(512) uint8_t audio[512]; size_t count = 1;
            require(clip.DecodeAudio(0, &count, audio, sizeof(audio)) == R3DSDK::DSDecodeOK && count == 1);
        }
        std::unique_ptr<Writer> writer; if (!probe) writer = std::make_unique<Writer>(folder, f);
        size_t bytes = size_t(f.width) * f.height * 4; void *data = nullptr;
        require(posix_memalign(&data, 16, bytes) == 0); std::unique_ptr<void, decltype(&free)> storage(data, free);
        R3DSDK::VideoDecodeJob job; job.Mode = scale == 4 ? R3DSDK::DECODE_QUARTER_RES_GOOD : R3DSDK::DECODE_EIGHT_RES_GOOD;
        job.PixelType = R3DSDK::PixelType_8Bit_BGRA_Interleaved; job.OutputBuffer = data; job.OutputBufferSize = bytes;
        for (uint64_t i = 0; i < (probe ? 1 : f.frames); ++i) {
            auto crc = clip.CheckFrame(i);
            require(crc == R3DSDK::DSDecodeOK || crc == R3DSDK::DSUnsupportedClipFormat);
            require(clip.DecodeVideoFrame(i, job) == R3DSDK::DSDecodeOK);
            if (writer) writer->append(data, bytes, i);
        }
        if (!probe) {
            writer->finish();
            audioFile(folder, f, 4, true, [&](uint64_t offset, uint32_t count, void *buffer, uint32_t bytes) {
                size_t read = count; require(clip.DecodeAudio(offset, &read, buffer, bytes) == R3DSDK::DSDecodeOK && read == count);
            });
        }
    }
    R3DSDK::FinalizeSdk(); return f;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        try {
            require(argc == 6); bool probe = std::string(argv[1]) == "probe";
            require(probe || std::string(argv[1]) == "prepare");
            NSString *folder = [NSString stringWithUTF8String:argv[3]];
            if (!probe) require([[NSFileManager defaultManager] createDirectoryAtPath:folder withIntermediateDirectories:NO attributes:nil error:nil]);
            Facts facts = std::string(argv[4]) == "braw" ? braw(argv[5], argv[2], folder, probe) : red(argv[5], argv[2], folder, probe);
            facts.print(probe); return 0;
        } catch (const std::exception &error) { fprintf(stderr, "RAW: %s\n", error.what()); return 1; }
    }
}
