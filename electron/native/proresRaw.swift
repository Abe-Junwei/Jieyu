import AVFoundation
import CoreVideo
import VideoToolbox

struct Audio: Codable {
    let start: Double
    let end: Double
    let channels: Int
    let rate: Int
}
struct Timeline: Codable {
    let duration: Double
    let times: [Double]
    let end: Double
    let audio: [Audio]
}
func require(_ valid: Bool) throws {
    if !valid { throw CocoaError(.fileReadCorruptFile) }
}
func readerOutput(_ asset: AVAsset, _ track: AVAssetTrack, _ settings: [String: Any]) throws -> (AVAssetReader, AVAssetReaderTrackOutput) {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    try require(reader.canAdd(output))
    reader.add(output)
    try require(reader.startReading())
    return (reader, output)
}
func inspect(_ asset: AVAsset, probe: Bool) async throws -> Timeline {
    let duration = try await asset.load(.duration).seconds
    try require(duration.isFinite && duration > 0 && duration <= 3600)
    let videos = try await asset.loadTracks(withMediaType: .video)
    try require(videos.count == 1)
    let video = videos[0]
    let range = try await video.load(.timeRange)
    let end = range.end.seconds
    try require(range.start.seconds >= 0 && end.isFinite && end <= duration + 0.002)
    let (reader, output) = try readerOutput(asset, video, [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_64RGBAHalf])
    var times: [Double] = []
    while let sample = output.copyNextSampleBuffer() {
        let time = sample.presentationTimeStamp.seconds
        try require(sample.imageBuffer != nil && time.isFinite && time >= 0 && time < end)
        try require(times.last.map { time > $0 } ?? true)
        times.append(time)
        try require(times.count <= 180000)
        if probe { reader.cancelReading(); break }
    }
    if let error = reader.error { throw error }
    try require(!times.isEmpty)
    let tracks = try await asset.loadTracks(withMediaType: .audio)
    try require(tracks.count <= 8)
    var audio: [Audio] = []
    for track in tracks {
        let descriptions = try await track.load(.formatDescriptions)
        try require(descriptions.count == 1)
        guard let format = descriptions.first?.audioStreamBasicDescription else { throw CocoaError(.fileReadCorruptFile) }
        let range = try await track.load(.timeRange)
        let rate = format.mSampleRate
        let channels = Int(format.mChannelsPerFrame)
        try require(rate.isFinite && rate >= 8000 && rate <= 192000 && rate.rounded() == rate && channels > 0 && channels <= 8)
        try require(range.start.seconds >= 0 && range.end.seconds.isFinite && range.end.seconds <= duration + 0.002)
        audio.append(Audio(start: range.start.seconds, end: range.end.seconds, channels: channels, rate: Int(rate)))
    }
    return Timeline(duration: duration, times: times, end: end, audio: audio)
}
func le<T: FixedWidthInteger>(_ value: T) -> Data {
    var number = value.littleEndian
    return withUnsafeBytes(of: &number) { Data($0) }
}
func waveHeader(_ frames: Int, _ audio: Audio) -> Data {
    let bytes = UInt32(frames * audio.channels * 2)
    var data = Data("RIFF".utf8); data.append(le(bytes + 36)); data.append(Data("WAVEfmt ".utf8))
    data.append(le(UInt32(16))); data.append(le(UInt16(1))); data.append(le(UInt16(audio.channels)))
    data.append(le(UInt32(audio.rate))); data.append(le(UInt32(audio.rate * audio.channels * 2)))
    data.append(le(UInt16(audio.channels * 2))); data.append(le(UInt16(16))); data.append(Data("data".utf8)); data.append(le(bytes))
    return data
}
func writeAudio(_ asset: AVAsset, _ folder: URL, _ facts: [Audio]) async throws {
    let tracks = try await asset.loadTracks(withMediaType: .audio)
    for (index, track) in tracks.enumerated() {
        let audio = facts[index], stride = audio.channels * 2
        let frames = Int(((audio.end - audio.start) * Double(audio.rate)).rounded())
        // shortcut: bound each PCM evidence file to 128 MiB; stream window evidence for longer sources later.
        try require(frames > 0 && frames <= (128 * 1024 * 1024 - 44) / stride)
        let file = folder.appendingPathComponent("audio-\(index).wav")
        try waveHeader(frames, audio).write(to: file, options: .withoutOverwriting)
        let handle = try FileHandle(forWritingTo: file)
        defer { try? handle.close() }
        try handle.seekToEnd()
        let (reader, output) = try readerOutput(asset, track, [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false])
        var written = 0
        func silence(_ count: Int) throws {
            var left = count * stride
            while left > 0 { let count = min(left, 65536); try handle.write(contentsOf: Data(count: count)); left -= count }
        }
        while let sample = output.copyNextSampleBuffer() {
            let time = sample.presentationTimeStamp.seconds
            try require(time.isFinite && time >= 0)
            let start = Int(((time - audio.start) * Double(audio.rate)).rounded())
            try require(start >= written - 1)
            if start >= frames { continue }
            if start > written { try silence(start - written); written = start }
            guard let buffer = sample.dataBuffer else { throw CocoaError(.fileReadCorruptFile) }
            let length = CMBlockBufferGetDataLength(buffer)
            try require(length == sample.numSamples * stride)
            let skip = max(0, written - start)
            let count = min(sample.numSamples - skip, frames - written)
            if count <= 0 { continue }
            var data = Data(count: count * stride)
            let status = data.withUnsafeMutableBytes { CMBlockBufferCopyDataBytes(buffer, atOffset: skip * stride, dataLength: count * stride, destination: $0.baseAddress!) }
            try require(status == noErr)
            try handle.write(contentsOf: data); written += count
        }
        if let error = reader.error { throw error }
        // Do not turn a truncated decode into a valid-looking silent tail.
        try require(frames - written <= 1)
        if written < frames { try silence(frames - written) }
    }
}
@main struct App {
    static func main() async {
        do {
            let args = CommandLine.arguments
            try require(args.count == 4 && ["probe", "prepare", "verify"].contains(args[1]))
            VTRegisterProfessionalVideoWorkflowVideoDecoders()
            let asset = AVURLAsset(url: URL(fileURLWithPath: args[2]))
            if args[1] != "verify" {
                let tracks = try await asset.loadTracks(withMediaType: .video)
                guard let first = tracks.first else { throw CocoaError(.fileReadCorruptFile) }
                let descriptions = try await first.load(.formatDescriptions)
                try require(descriptions.count == 1 && descriptions.allSatisfy { [0x61707268, 0x6170726E].contains(CMFormatDescriptionGetMediaSubType($0)) })
            }
            let facts = try await inspect(asset, probe: args[1] == "probe")
            if args[1] != "probe" {
                let folder = URL(fileURLWithPath: args[3], isDirectory: true)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
                try await writeAudio(asset, folder, facts.audio)
                if args[1] == "prepare" {
                    guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPreset1920x1080) else { throw CocoaError(.fileWriteUnknown) }
                    try await export.export(to: folder.appendingPathComponent("video.mp4"), as: .mp4)
                }
            }
            FileHandle.standardOutput.write(try JSONEncoder().encode(facts))
        } catch {
            FileHandle.standardError.write(Data("ProRes RAW: \(error)\n".utf8))
            exit(1)
        }
    }
}
