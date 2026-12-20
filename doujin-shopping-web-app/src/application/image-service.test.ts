import { describe, expect, it } from 'vitest'

import { ImageDecodeError } from '../domain'
import {
  BrowserImageService,
  ObjectUrlRegistry,
  type DecodableImageElement,
  type ObjectUrlApi,
} from './image-service'

function createObjectUrlHarness(): {
  api: ObjectUrlApi
  created: Blob[]
  revoked: string[]
} {
  const created: Blob[] = []
  const revoked: string[] = []
  return {
    api: {
      createObjectURL: (blob) => {
        created.push(blob)
        return `blob:test-${created.length}`
      },
      revokeObjectURL: (url) => {
        revoked.push(url)
      },
    },
    created,
    revoked,
  }
}

describe('ObjectUrlRegistry', () => {
  it('生成したURLだけを一度ずつ解放する', () => {
    const harness = createObjectUrlHarness()
    const registry = new ObjectUrlRegistry(harness.api)
    const first = registry.create(new Blob(['first']))
    const second = registry.create(new Blob(['second']))

    registry.release(first)
    registry.release(first)
    registry.releaseAll()

    expect(harness.created).toHaveLength(2)
    expect(harness.revoked).toEqual([first, second])
  })
})

describe('BrowserImageService', () => {
  it('対応画像をdecodeし、元のBlob、MIME形式、実寸を返してURLを解放する', async () => {
    const harness = createObjectUrlHarness()
    const registry = new ObjectUrlRegistry(harness.api)
    const image: DecodableImageElement = {
      src: '',
      naturalWidth: 640,
      naturalHeight: 480,
      decode: async () => {
        expect(image.src).toBe('blob:test-1')
      },
    }
    const service = new BrowserImageService(registry, () => image)
    const file = new Blob(['png-data'], { type: 'image/png' })

    await expect(service.decode(file)).resolves.toEqual({
      data: file,
      mimeType: 'image/png',
      width: 640,
      height: 480,
    })
    expect(harness.revoked).toEqual(['blob:test-1'])
  })

  it('非対応形式はObject URLを作らず理由を示す', async () => {
    const harness = createObjectUrlHarness()
    const service = new BrowserImageService(
      new ObjectUrlRegistry(harness.api),
      () => {
        throw new Error('画像要素は作成されない')
      },
    )

    await expect(
      service.decode(new Blob(['svg'], { type: 'image/svg+xml' })),
    ).rejects.toMatchObject({
      name: 'ImageDecodeError',
      message: '画像はJPEG、PNG、WebP形式を選択してください。',
    })
    expect(harness.created).toHaveLength(0)
  })

  it('破損画像のdecode失敗をImageDecodeErrorに変換してURLを解放する', async () => {
    const harness = createObjectUrlHarness()
    const service = new BrowserImageService(
      new ObjectUrlRegistry(harness.api),
      () => ({
        src: '',
        naturalWidth: 0,
        naturalHeight: 0,
        decode: async () => {
          throw new DOMException('デコード失敗', 'EncodingError')
        },
      }),
    )

    await expect(
      service.decode(new Blob(['broken'], { type: 'image/webp' })),
    ).rejects.toBeInstanceOf(ImageDecodeError)
    expect(harness.revoked).toEqual(['blob:test-1'])
  })
})
