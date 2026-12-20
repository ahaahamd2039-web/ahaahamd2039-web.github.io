import {
  ImageDecodeError,
  ValidationError,
  validateImageInput,
  validateImageMimeType,
  type ImageInput,
} from '../domain'

/** Object URLを生成・解放するブラウザーAPIの最小境界。 */
export interface ObjectUrlApi {
  createObjectURL(blob: Blob): string
  revokeObjectURL(url: string): void
}

/**
 * Object URLの生成と解放を集約し、解放済みURLの二重解放を防ぐ。
 * 画面で継続利用するURLも、画像デコード中だけ使うURLもこのクラスを経由する。
 */
export class ObjectUrlRegistry {
  private readonly api: ObjectUrlApi
  private readonly activeUrls = new Set<string>()

  constructor(api: ObjectUrlApi = URL) {
    this.api = api
  }

  create(blob: Blob): string {
    const url = this.api.createObjectURL(blob)
    this.activeUrls.add(url)
    return url
  }

  release(url: string): void {
    if (!this.activeUrls.delete(url)) {
      return
    }
    this.api.revokeObjectURL(url)
  }

  releaseAll(): void {
    for (const url of [...this.activeUrls]) {
      this.release(url)
    }
  }
}

export interface DecodableImageElement {
  src: string
  readonly naturalWidth: number
  readonly naturalHeight: number
  decode(): Promise<void>
}

export type ImageElementFactory = () => DecodableImageElement

/** 対応画像を実デコードし、保存用Blobと画像寸法を返す境界。 */
export interface ImageService {
  decode(file: Blob): Promise<ImageInput>
}

function unsupportedImageError(): ImageDecodeError {
  return new ImageDecodeError(
    '画像はJPEG、PNG、WebP形式を選択してください。',
  )
}

/** HTMLImageElement.decode()を使うブラウザー向け画像サービス。 */
export class BrowserImageService implements ImageService {
  private readonly objectUrls: ObjectUrlRegistry
  private readonly createImageElement: ImageElementFactory

  constructor(
    objectUrls: ObjectUrlRegistry = new ObjectUrlRegistry(),
    createImageElement: ImageElementFactory = () => document.createElement('img'),
  ) {
    this.objectUrls = objectUrls
    this.createImageElement = createImageElement
  }

  async decode(file: Blob): Promise<ImageInput> {
    let mimeType: ImageInput['mimeType']
    try {
      mimeType = validateImageMimeType(file.type)
    } catch (error) {
      if (error instanceof ValidationError) {
        throw unsupportedImageError()
      }
      throw error
    }

    let objectUrl: string | undefined
    try {
      objectUrl = this.objectUrls.create(file)
      const image = this.createImageElement()
      image.src = objectUrl
      await image.decode()

      if (
        !Number.isSafeInteger(image.naturalWidth) ||
        image.naturalWidth < 1 ||
        !Number.isSafeInteger(image.naturalHeight) ||
        image.naturalHeight < 1
      ) {
        throw new ImageDecodeError()
      }

      return validateImageInput({
        data: file,
        mimeType,
        width: image.naturalWidth,
        height: image.naturalHeight,
      })
    } catch (error) {
      if (error instanceof ImageDecodeError) {
        throw error
      }
      throw new ImageDecodeError()
    } finally {
      if (objectUrl !== undefined) {
        this.objectUrls.release(objectUrl)
      }
    }
  }
}
