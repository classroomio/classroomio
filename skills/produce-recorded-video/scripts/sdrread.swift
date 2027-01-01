// HDR (HLG / Dolby Vision) iPhone video to SDR BT.709 BGRA frames on stdout, tone-mapped by AVFoundation the way Photos and QuickTime show it.
// Usage: swiftc -O sdrread.swift -o sdrread && ./sdrread in.mov | ffmpeg -f rawvideo -pix_fmt bgra -s 3840x2160 -r 60 -i - ...
// Frames come out unrotated: add hflip,vflip for a source with a 180° rotation tag.
import AVFoundation
import Foundation

let url = URL(fileURLWithPath: CommandLine.arguments[1])
let asset = AVURLAsset(url: url)
let semaphore = DispatchSemaphore(value: 0)
var videoTrack: AVAssetTrack?
Task {
    videoTrack = try await asset.loadTracks(withMediaType: .video).first
    semaphore.signal()
}
semaphore.wait()
let reader = try AVAssetReader(asset: asset)
let settings: [String: Any] = [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
    ]
]
let output = AVAssetReaderTrackOutput(track: videoTrack!, outputSettings: settings)
output.alwaysCopiesSampleData = false
reader.add(output)
reader.startReading()
let stdout = FileHandle.standardOutput
var count = 0
while let sample = output.copyNextSampleBuffer() {
    guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    let width = CVPixelBufferGetWidth(buffer), height = CVPixelBufferGetHeight(buffer)
    let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
    let base = CVPixelBufferGetBaseAddress(buffer)!
    var frame = Data(capacity: width * height * 4)
    for row in 0..<height { frame.append(Data(bytesNoCopy: base + row * rowBytes, count: width * 4, deallocator: .none)) }
    CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
    stdout.write(frame)
    count += 1
}
FileHandle.standardError.write("frames \(count) status \(reader.status.rawValue)\n".data(using: .utf8)!)
