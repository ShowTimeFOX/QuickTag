// The sample video for the video checks, made in the test browser itself (no
// binary fixture, no ffmpeg): WebCodecs encodes 12 VP8 key frames (2 per
// second, 6 s, a different color and number each), and a minimal WebM muxer
// writes them with a Duration and Cues, so the video can seek. Evaluated in
// a test page; resolves to the file as base64.
export const SAMPLE_VIDEO = Object.freeze({ seconds: 6, framesPerSecond: 2, width: 320, height: 180 });

export const MAKE_SAMPLE_VIDEO = `(async () => {
  const { seconds, framesPerSecond, width, height } = ${JSON.stringify(SAMPLE_VIDEO)};
  if (typeof VideoEncoder !== "function") throw new Error("WebCodecs VideoEncoder is not available");
  const frameCount = seconds * framesPerSecond;
  const frameMs = 1000 / framesPerSecond;
  const chunks = [];
  let failure = null;
  const encoder = new VideoEncoder({ output: (chunk) => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); chunks.push(data); }, error: (error) => (failure = error) });
  encoder.configure({ codec: "vp8", width, height, bitrate: 400000, framerate: framesPerSecond });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  for (let index = 0; index < frameCount; index += 1) {
    context.fillStyle = "hsl(" + index * 30 + " 70% 45%)";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#fff";
    context.font = "bold 96px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(index), width / 2, height / 2);
    const frame = new VideoFrame(canvas, { timestamp: index * frameMs * 1000, duration: frameMs * 1000 });
    encoder.encode(frame, { keyFrame: true });
    frame.close();
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  if (chunks.length !== frameCount) throw new Error("Encoded " + chunks.length + " of " + frameCount + " frames");

  // EBML with 8-byte sizes everywhere (EBMLMaxSizeLength 8): simple and fixed-width.
  const bytesOf = (value, length) => { const out = new Uint8Array(length); for (let i = length - 1; i >= 0; i -= 1) { out[i] = value % 256; value = Math.floor(value / 256); } return out; };
  const idBytes = (hex) => Uint8Array.from(hex.match(/../g).map((pair) => parseInt(pair, 16)));
  const concat = (parts) => { const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let offset = 0; parts.forEach((part) => { out.set(part, offset); offset += part.length; }); return out; };
  const size = (length) => { const out = bytesOf(length, 8); out[0] = 0x01; return out; };
  const element = (hex, ...payload) => { const body = concat(payload); return concat([idBytes(hex), size(body.length), body]); };
  const uint = (value) => bytesOf(value, 8);
  const text = (value) => new TextEncoder().encode(value);
  const float = (value) => { const out = new Uint8Array(8); new DataView(out.buffer).setFloat64(0, value); return out; };

  const header = element("1A45DFA3", element("4286", uint(1)), element("42F7", uint(1)), element("42F2", uint(4)), element("42F3", uint(8)), element("4282", text("webm")), element("4287", uint(2)), element("4285", uint(2)));
  const info = element("1549A966", element("2AD7B1", uint(1000000)), element("4489", float(seconds * 1000)), element("4D80", text("QuickTag tests")), element("5741", text("QuickTag tests")));
  const tracks = element("1654AE6B", element("AE", element("D7", uint(1)), element("73C5", uint(1)), element("83", uint(1)), element("86", text("V_VP8")), element("E0", element("B0", uint(width)), element("BA", uint(height)))));
  const clusters = chunks.map((data, index) => element("1F43B675", element("E7", uint(Math.round(index * frameMs))), element("A3", Uint8Array.of(0x81, 0, 0, 0x80), data)));
  const cues = (positions) => element("1C53BB6B", ...positions.map((position, index) => element("BB", element("B3", uint(Math.round(index * frameMs))), element("B7", element("F7", uint(1)), element("F1", uint(position))))));
  // Cue positions count from the start of the Segment's data; the Cues size does not depend on them.
  const cuesLength = cues(clusters.map(() => 0)).length;
  let position = info.length + tracks.length + cuesLength;
  const positions = clusters.map((cluster) => { const start = position; position += cluster.length; return start; });
  const segment = element("18538067", info, tracks, cues(positions), ...clusters);
  const file = concat([header, segment]);
  let binary = "";
  for (let offset = 0; offset < file.length; offset += 0x8000) binary += String.fromCharCode(...file.subarray(offset, offset + 0x8000));
  return btoa(binary);
})()`;
