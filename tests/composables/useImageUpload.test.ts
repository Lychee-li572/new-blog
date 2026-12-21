import { afterEach, beforeEach, describe, expect, it, vi, beforeAll } from "vitest"
import { uploadImage } from "@/composables/useImageUpload"

// Polyfill browser APIs that jsdom doesn't support
beforeAll(() => {
  class FakeImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    width = 100
    height = 100
    set src(_val: string) {
      setTimeout(() => this.onload?.(), 5)
    }
  }
  vi.stubGlobal("Image", FakeImage)
  vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:fake" })

  HTMLCanvasElement.prototype.getContext = function () {
    return { drawImage: () => {} } as unknown as CanvasRenderingContext2D
  }
  HTMLCanvasElement.prototype.toBlob = function (
    cb: BlobCallback,
    type?: string,
  ) {
    cb(new Blob(["fake-compressed"], { type: type || "image/webp" }))
  }
})

const mockUpload = vi.hoisted(() =>
  vi.fn().mockImplementation(async (path: string) => ({
    url: `https://new-blog-images.public.blob.vercel-storage.com/${path}`,
    pathname: path,
  })),
)

vi.mock("@vercel/blob/client", () => ({
  upload: mockUpload,
}))

describe("uploadImage", () => {
  beforeEach(() => {
    mockUpload.mockClear()
    mockUpload.mockImplementation(async (path: string) => ({
      url: `https://new-blog-images.public.blob.vercel-storage.com/${path}`,
      pathname: path,
    }))
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it("accepts valid image types and uploads through the admin token endpoint", async () => {
    const file = new File(["fake-image"], "test.jpg", { type: "image/jpeg" })
    const result = await uploadImage(file)

    expect(result.url).toContain("public.blob.vercel-storage.com")
    expect(mockUpload).toHaveBeenCalledOnce()
    const [path, body, options] = mockUpload.mock.calls[0]
    expect(path).toMatch(/^articles\/\d{4}-\d{2}-\d{2}\/[a-z0-9]+_test\.jpg$/)
    expect(body).toBeInstanceOf(File)
    expect(options).toMatchObject({
      access: "public",
      handleUploadUrl: "/api/admin/images",
      headers: { "X-Blog-Admin": "1" },
    })
  })

  it("rejects unsupported file types", async () => {
    const file = new File(["fake"], "test.pdf", { type: "application/pdf" })
    await expect(uploadImage(file)).rejects.toThrow("不支持的文件格式")
    expect(mockUpload).not.toHaveBeenCalled()
  })

  it("rejects files over 10MB", async () => {
    const largeBuffer = new ArrayBuffer(11 * 1024 * 1024)
    const file = new File([largeBuffer], "large.jpg", { type: "image/jpeg" })
    await expect(uploadImage(file)).rejects.toThrow("不能超过 10MB")
    expect(mockUpload).not.toHaveBeenCalled()
  })

  it("includes date and uuid in storage path", async () => {
    const file = new File(["data"], "photo.jpg", { type: "image/jpeg" })
    const result = await uploadImage(file)
    expect(result.path).toMatch(
      /^articles\/\d{4}-\d{2}-\d{2}\/[a-z0-9]+_photo\.jpg$/,
    )
  })

  it("wraps upload failures with a Chinese message", async () => {
    mockUpload.mockRejectedValueOnce(new Error("network error"))
    const file = new File(["data"], "fail.jpg", { type: "image/jpeg" })
    await expect(uploadImage(file)).rejects.toThrow("图片上传失败")
  })
})
