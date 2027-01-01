// Apple Vision person mask for every BGRA frame on stdin; writes one 8-bit gray mask per frame (white = person) to stdout.
// Usage: swiftc -O personmask.swift -o personmask && ffmpeg ... -f rawvideo -pix_fmt bgra - | personmask 1920 1080 > masks.gray
import Foundation
import Vision
import CoreImage
import CoreVideo

let args = CommandLine.arguments
let width = Int(args[1])!, height = Int(args[2])!
let frameBytes = width * height * 4
let input = FileHandle.standardInput
let output = FileHandle.standardOutput
let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
let request = VNGeneratePersonSegmentationRequest()
request.qualityLevel = .accurate
request.outputPixelFormat = kCVPixelFormatType_OneComponent8
var maskBytes = [UInt8](repeating: 0, count: width * height)
let handler = VNSequenceRequestHandler()

var labels = [Int32](repeating: 0, count: 0)
var queue = [Int](repeating: 0, count: 0)

func keepLargestComponent(_ mask: inout [UInt8], _ width: Int, _ height: Int) {
    let count = width * height
    if labels.count != count { labels = [Int32](repeating: 0, count: count); queue = [Int](repeating: 0, count: count) }
    for i in 0..<count { labels[i] = 0 }
    var bestLabel: Int32 = 0, bestSize = 0, label: Int32 = 0
    for start in 0..<count where mask[start] > 64 && labels[start] == 0 {
        label += 1
        var head = 0, tail = 0
        queue[tail] = start; tail += 1; labels[start] = label
        while head < tail {
            let index = queue[head]; head += 1
            let x = index % width, y = index / width
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let nx = x + dx, ny = y + dy
                if nx < 0 || ny < 0 || nx >= width || ny >= height { continue }
                let next = ny * width + nx
                if mask[next] > 64 && labels[next] == 0 { labels[next] = label; queue[tail] = next; tail += 1 }
            }
        }
        if tail > bestSize { bestSize = tail; bestLabel = label }
    }
    for i in 0..<count where labels[i] != bestLabel {
        if labels[i] != 0 { mask[i] = 0 } else if mask[i] > 0 {
            let x = i % width, y = i / width
            var nearBest = false
            for dy in -3...3 { for dx in -3...3 {
                let nx = x + dx, ny = y + dy
                if nx >= 0 && ny >= 0 && nx < width && ny < height && labels[ny * width + nx] == bestLabel { nearBest = true }
            } }
            if !nearBest { mask[i] = 0 }
        }
    }
}

func readExactly(_ count: Int) -> Data? {
    var data = Data(capacity: count)
    while data.count < count {
        let chunk = input.readData(ofLength: count - data.count)
        if chunk.isEmpty { return nil }
        data.append(chunk)
    }
    return data
}

while let frame = readExactly(frameBytes) {
    var pixelBuffer: CVPixelBuffer?
    CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, nil, &pixelBuffer)
    let buffer = pixelBuffer!
    CVPixelBufferLockBaseAddress(buffer, [])
    let base = CVPixelBufferGetBaseAddress(buffer)!
    let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
    frame.withUnsafeBytes { raw in
        for row in 0..<height {
            memcpy(base + row * rowBytes, raw.baseAddress! + row * width * 4, width * 4)
        }
    }
    CVPixelBufferUnlockBaseAddress(buffer, [])
    try handler.perform([request], on: buffer)
    let mask = request.results!.first!.pixelBuffer
    let maskImage = CIImage(cvPixelBuffer: mask)
    let scaleX = CGFloat(width) / maskImage.extent.width
    let scaleY = CGFloat(height) / maskImage.extent.height
    let scaled = maskImage.transformed(by: CGAffineTransform(scaleX: scaleX, y: scaleY))
    context.render(scaled, toBitmap: &maskBytes, rowBytes: width, bounds: CGRect(x: 0, y: 0, width: width, height: height), format: .L8, colorSpace: nil)
    keepLargestComponent(&maskBytes, width, height)
    output.write(Data(maskBytes))
}
