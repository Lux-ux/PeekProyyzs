import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MusicService, normalizeMusicTrack, normalizePlaylistSummary, parseMusicLink } from '../../src/music-sdk/music-service.js'

describe('normalizeMusicTrack', () => {
  it('统一 musicSdk 的歌曲字段和音质', () => {
    const track = normalizeMusicTrack(
      {
        songmid: 123,
        source: 'wy',
        name: '晴天',
        singer: '周杰伦',
        albumName: '叶惠美',
        interval: '04:29',
        img: 'https://img.example.test/cover.jpg',
        types: [{ type: '128k' }, { type: '320k' }, { type: 'unknown' }]
      },
      'wy'
    )

    expect(track).toMatchObject({
      id: '123',
      source: 'wy',
      name: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      durationSeconds: 269,
      qualities: ['128k', '320k']
    })
  })

  it('缺少必要字段时返回 null', () => {
    expect(normalizeMusicTrack({ source: 'wy', name: '无歌手' }, 'wy')).toBeNull()
  })
})

describe('normalizePlaylistSummary', () => {
  it('统一 musicSdk 的歌单摘要字段', () => {
    expect(normalizePlaylistSummary({
      id: 123,
      source: 'wy',
      name: '周杰伦精选',
      author: '测试用户',
      img: 'https://img.example.test/list.jpg',
      total: 50
    }, 'wy')).toEqual({
      id: '123',
      source: 'wy',
      name: '周杰伦精选',
      author: '测试用户',
      coverUrl: 'https://img.example.test/list.jpg',
      trackCount: 50
    })
  })
})

describe('MusicService 搜索错误', () => {
  it('全部平台加载失败时返回明确错误而不是空结果', async () => {
    const missingRoot = join(tmpdir(), `missing-music-sdk-${randomUUID()}`)
    const cacheDirectory = join(tmpdir(), `music-sdk-cache-${randomUUID()}`)
    const service = new MusicService(missingRoot, cacheDirectory)

    await expect(service.search('晴天', ['wy'])).rejects.toMatchObject({
      code: 'SOURCE_REQUEST_FAILED'
    })
    await expect(service.searchPlaylists('周杰伦', ['wy'])).rejects.toMatchObject({
      code: 'SOURCE_REQUEST_FAILED'
    })
  })
})

describe('parseMusicLink', () => {
  it('识别网易歌曲和歌单链接', () => {
    expect(parseMusicLink('https://music.163.com/#/song?id=347230')).toEqual({
      platform: 'wy',
      resourceType: 'song',
      id: '347230'
    })
    expect(parseMusicLink('https://music.163.com/playlist?id=123456')).toEqual({
      platform: 'wy',
      resourceType: 'playlist',
      id: '123456'
    })
  })

  it('识别 QQ、酷我和酷狗歌单链接', () => {
    expect(parseMusicLink('https://y.qq.com/n/ryqq/playlist/7217720898')).toMatchObject({
      platform: 'tx',
      resourceType: 'playlist',
      id: '7217720898'
    })
    expect(parseMusicLink('https://www.kuwo.cn/playlist_detail/2849349915')).toMatchObject({
      platform: 'kw',
      resourceType: 'playlist',
      id: '2849349915'
    })
    expect(parseMusicLink('https://www.kugou.com/yy/special/single/123456.html')).toMatchObject({
      platform: 'kg',
      resourceType: 'playlist',
      id: '123456'
    })
  })

  it('拒绝不支持的链接', () => {
    expect(() => parseMusicLink('https://example.com/song/1')).toThrow('不支持的音乐链接')
  })
})
