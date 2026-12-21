import { afterEach, describe, expect, it, vi, beforeAll } from "vitest"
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

const mockUpload = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }))
const mockGetPublicUrl = vi.hoisted(() =>
  vi.fn(() => ({
    data: {
      publicUrl:
        "https://mlirosdyjyytxzorsoum.supabase.co/storage/v1/object/public/blog-images/articles/2026-07-02/test_img.jpg",
    },
  })),
)

vi.mock("@/utils/supabase", () => ({
  supabase: {
    storage: {
      from: vi.fn(() => ({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      })),
    },
  },
}))

describe("uploadImage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("独立预览接口模式下拒绝上传并提示", async () => {
    vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
    const file = new File(["fake-image"], "test.jpg", { type: "image/jpeg" })
    await expect(uploadImage(file)).rejects.toThrow("独立预览暂未接入图片上传")
    expect(mockUpload).not.toHaveBeenCalled()
  })

  it("accepts valid image types", { timeout: 1000 }, async () => {
    const file = new File(["fake-image"], "test.jpg", { type: "image/jpeg" })
    const result = await uploadImage(file)
    expect(result.url).toContain("supabase.co")
    expect(result.url).toContain("blog-images")
  })

  it("rejects unsupported file types", async () => {
    const file = new File(["fake"], "test.pdf", { type: "application/pdf" })
    await expect(uploadImage(file)).rejects.toThrow("不支持的文件格式")
  })

  it("rejects files over 10MB", async () => {
    const largeBuffer = new ArrayBuffer(11 * 1024 * 1024)
    const file = new File([largeBuffer], "large.jpg", { type: "image/jpeg" })
    await expect(uploadImage(file)).rejects.toThrow("不能超过 10MB")
  })

  it("includes date and uuid in storage path", { timeout: 1000 }, async () => {
    const file = new File(["data"], "photo.jpg", { type: "image/jpeg" })
    const result = await uploadImage(file)
    expect(result.path).toMatch(
      /^articles\/\d{4}-\d{2}-\d{2}\/[a-z0-9]+_photo\.jpg$/,
    )
  })

  it("retries upload on failure", { timeout: 1000 }, async () => {
    // First upload call fails, second succeeds
    mockUpload
      .mockResolvedValueOnce({ error: new Error("network error") })
      .mockResolvedValueOnce({ error: null })

    const file = new File(["data"], "retry.jpg", { type: "image/jpeg" })
    const result = await uploadImage(file)
    expect(result.url).toContain("supabase.co")
    expect(mockUpload).toHaveBeenCalledTimes(2)
  })
})
