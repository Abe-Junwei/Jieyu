#!/usr/bin/env bash
set -euo pipefail

repo=$(cd -- "$(dirname -- "$0")/.." && pwd)
stage="$repo/.tmp/desktop-ffmpeg"
proxy_experiment=${JIEYU_DESKTOP_PROXY_EXPERIMENT:-0}
if [[ "$proxy_experiment" == 1 ]]; then
  stage="$repo/.tmp/desktop-ffmpeg-proxy-experiment"
fi
archive="$stage/source/ffmpeg-9.1.tar.xz"
sha=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
mkdir -p "$stage/source" "$stage/notices"
case "$(uname -s):$(uname -m)" in
  Darwin:arm64)
    export MACOSX_DEPLOYMENT_TARGET=13.0
    binary=ffmpeg
    probe=ffprobe
    platform_flags=(--enable-static --disable-shared)
    jobs=$(sysctl -n hw.ncpu)
    ;;
  MINGW64_NT*:x86_64|UCRT64_NT*:x86_64)
    binary=ffmpeg.exe
    probe=ffprobe.exe
    platform_flags=(--enable-static --disable-shared --extra-ldflags=-static)
    jobs=$(nproc)
    ;;
  *)
    printf '%s\n' 'Build on macOS arm64 or in an MSYS2 UCRT64 x64 shell.' >&2
    exit 1
    ;;
esac

if [[ ! -f "$archive" ]]; then
  curl --fail --silent --show-error --location https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz -o "$archive.download"
  mv "$archive.download" "$archive"
fi
if command -v shasum >/dev/null; then
  checksum=$(shasum -a 256 "$archive")
else
  checksum=$(sha256sum "$archive")
fi
if [[ "${checksum%% *}" != "$sha" ]]; then
  printf '%s\n' 'FFmpeg source checksum mismatch.' >&2
  exit 1
fi

proxy_flags=()
if [[ "$proxy_experiment" == 1 ]]; then
  proxy_flags=(--enable-decoder=prores --enable-muxer=mp4 --enable-encoder=aac)
  if [[ "$binary" == ffmpeg.exe ]]; then
    proxy_flags+=(--enable-mediafoundation --enable-encoder=h264_mf)
  else
    proxy_flags+=(--enable-videotoolbox --enable-encoder=h264_videotoolbox)
  fi
fi

cd "$stage/source"
tar -xf "$archive"
cd ffmpeg-9.1
./configure \
  --disable-everything --disable-autodetect --disable-doc --disable-network --disable-debug \
  --disable-ffplay --disable-avdevice --disable-sdl2 \
  --enable-swscale --enable-zlib \
  --enable-protocol=file,pipe \
  --enable-demuxer=wav,mp3,mov,matroska,aac,flac,ogg,aiff,caf \
  --enable-decoder=h264,hevc,vp8,vp9,av1,aac,alac,flac,mp3,mp3float,opus,vorbis,pcm_alaw,pcm_mulaw,pcm_s8,pcm_u8,pcm_s16be,pcm_s16le,pcm_s24be,pcm_s24le,pcm_s32be,pcm_s32le,pcm_f32be,pcm_f32le,pcm_f64be,pcm_f64le,adpcm_ima_qt,adpcm_ima_wav,adpcm_ms \
  --enable-muxer=pcm_s16le,image2pipe --enable-encoder=pcm_s16le,png \
  --enable-parser=h264,hevc,vp8,vp9,av1,aac,aac_latm,flac,mpegaudio,opus,vorbis \
  --enable-filter=abuffer,abuffersink,aformat,aresample,anull,atrim,asetpts,apad,showspectrumpic,crop,format,scale,buffer,buffersink,null \
  "${platform_flags[@]}" ${proxy_flags[@]+"${proxy_flags[@]}"}
make -j "$jobs" "$binary" "$probe"
"./$probe" -version >/dev/null
filters=$("./$binary" -hide_banner -filters)
encoders=$("./$binary" -hide_banner -encoders)
grep -q 'showspectrumpic' <<< "$filters"
grep -Eq '[[:space:]]png[[:space:]]' <<< "$encoders"
"./$binary" -hide_banner -L > "$stage/notices/build.txt" 2>&1
grep -q 'modify it under the terms of the GNU Lesser General Public' "$stage/notices/build.txt"
"./$binary" -hide_banner -buildconf >> "$stage/notices/build.txt" 2>&1
cp COPYING.LGPLv2.1 LICENSE.md "$archive" "$repo/scripts/build-desktop-ffmpeg.sh" "$stage/notices/"
cp "$binary" "$probe" "$stage/"
