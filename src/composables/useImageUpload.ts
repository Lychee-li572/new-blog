/**
 * 图片上传 composable
 *
 * 流程：文件类型/大小校验 → canvas 压缩 → Supabase Storage 上传 → 返回公开 URL
 */

import { isApiMode } from "@/api/config"
import { supabase } from "@/utils/supabase"

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const MAX_WIDTH = 1920
const COMPRESS_QUALITY = 0.85

export interface UploadResult {
  url: string
  path: string
}

function generateStoragePath(file: File): string {
  const date = new Date().toISOString().slice(0, 10)
  const uuid = Math.random().toString(36).slice(2, 10)
  const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_")
  return `articles/${date}/${uuid}_${safeName}`
}

/**
 * 客户端压缩图片（canvas），输出 WebP 格式
 */
export function compressImage(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // GIF 不压缩，直接返回
    if (file.type === "image/gif") {
      resolve(file)
      return
    }

    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement("canvas")
      let { width, height } = img

      if (width > MAX_WIDTH) {
        height = Math.round(height * (MAX_WIDTH / width))
        width = MAX_WIDTH
      }

      canvas.width = width
      canvas.height = height

      const ctx = canvas.getContext("2d")
      if (!ctx) {
        reject(new Error("无法创建 canvas 上下文"))
        return
      }

      ctx.drawImage(img, 0, 0, width, height)

      const outputType = file.type === "image/png" ? "image/png" : "image/webp"
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob)
          else reject(new Error("图片压缩失败"))
        },
        outputType,
        outputType === "image/png" ? 1 : COMPRESS_QUALITY,
      )
    }

    img.onerror = () => reject(new Error("图片加载失败"))
    img.src = URL.createObjectURL(file)
  })
}

/**
 * 上传图片到 Supabase Storage，返回公开 URL
 */
export async function uploadImage(
  file: File,
  signal?: AbortSignal,
): Promise<UploadResult> {
  if (isApiMode()) {
    throw new Error("独立预览暂未接入图片上传，请继续使用现有图片地址")
  }

  // 文件类型校验
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error(`不支持的文件格式: ${file.type}，仅支持 JPG/PNG/WebP/GIF`)
  }

  // 文件大小校验
  if (file.size > MAX_FILE_SIZE) {
    throw new Error("图片大小不能超过 10MB")
  }

  // 客户端压缩
  const compressed = await compressImage(file)

  // 构造路径并上传
  const path = generateStoragePath(file)
  const uploadFile = new File([compressed], file.name, {
    type: compressed.type || file.type,
  })

  const { error } = await supabase.storage
    .from("blog-images")
    .upload(path, uploadFile, {
      cacheControl: "31536000",
      upsert: false,
      ...(signal ? { signal } : {}),
    })

  if (error) {
    // 自动重试一次
    const { error: retryError } = await supabase.storage
      .from("blog-images")
      .upload(path, uploadFile, {
        cacheControl: "31536000",
        upsert: false,
      })

    if (retryError) {
      throw new Error(
        retryError.message === "The resource already exists"
          ? "图片上传失败：文件已存在"
          : `图片上传失败: ${retryError.message}`,
      )
    }
  }

  // 获取公开 URL
  const { data: urlData } = supabase.storage
    .from("blog-images")
    .getPublicUrl(path)

  return { url: urlData.publicUrl, path }
}
