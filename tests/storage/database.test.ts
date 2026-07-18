import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DownloadGroup } from '../../src/shared/contracts.js'
import { AppDatabase } from '../../src/storage/database.js'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createDatabasePath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'peekpro-downloader-db-'))
  temporaryDirectories.push(directory)
  return join(directory, 'app.db')
}

describe('AppDatabase', () => {
  it('保存设置并在重新打开后恢复', async () => {
    const databasePath = await createDatabasePath()
    const firstDatabase = new AppDatabase(databasePath)

    expect(firstDatabase.getSettings()).toMatchObject({ concurrency: 3, batchDirectory: null })
    firstDatabase.updateSettings({ concurrency: 5, batchDirectory: 'D:\\Music' })
    firstDatabase.close()

    const reopenedDatabase = new AppDatabase(databasePath)
    expect(reopenedDatabase.getSettings()).toMatchObject({
      concurrency: 5,
      batchDirectory: 'D:\\Music'
    })
    reopenedDatabase.close()
  })

  it('拒绝超出范围的并发设置', async () => {
    const databasePath = await createDatabasePath()
    const database = new AppDatabase(databasePath)

    expect(() => database.updateSettings({ concurrency: 8 })).toThrow('输入参数无效')
    database.close()
  })

  it('使用事务保存并恢复任务组', async () => {
    const databasePath = await createDatabasePath()
    const database = new AppDatabase(databasePath)
    const now = new Date().toISOString()
    const groupId = randomUUID()
    const group: DownloadGroup = {
      id: groupId,
      title: '测试批量下载',
      mode: 'batch',
      createdAt: now,
      tasks: [
        {
          id: randomUUID(),
          groupId,
          track: {
            id: 'song-1',
            source: 'wy',
            name: '晴天',
            artist: '周杰伦',
            qualities: ['128k', '320k'],
            raw: { songmid: 1 }
          },
          quality: '320k',
          saveMode: 'audio',
          targetDirectory: 'D:\\Music',
          status: 'downloading',
          priority: 0,
          receivedBytes: 1024,
          totalBytes: 4096,
          outputPath: null,
          errorCode: null,
          errorMessage: null,
          createdAt: now,
          updatedAt: now
        }
      ]
    }

    database.saveDownloadGroup(group)
    database.close()

    const reopenedDatabase = new AppDatabase(databasePath)
    expect(reopenedDatabase.listRecoverableGroups()).toEqual([group])
    expect(reopenedDatabase.integrityCheck()).toBe(true)
    reopenedDatabase.close()
  })

  it('恢复混合批次时保留同组已经完成的任务', async () => {
    const databasePath = await createDatabasePath()
    const database = new AppDatabase(databasePath)
    const now = new Date().toISOString()
    const groupId = randomUUID()
    const group: DownloadGroup = {
      id: groupId,
      title: '混合状态批次',
      mode: 'batch',
      createdAt: now,
      tasks: ['completed', 'downloading'].map((status, index) => ({
        id: randomUUID(),
        groupId,
        track: {
          id: `song-${index}`,
          source: 'wy',
          name: `歌曲 ${index}`,
          artist: '测试歌手',
          qualities: ['128k' as const],
          raw: {}
        },
        quality: '128k' as const,
        saveMode: 'audio' as const,
        targetDirectory: 'D:\\Music',
        status: status as 'completed' | 'downloading',
        priority: 0,
        receivedBytes: status === 'completed' ? 2048 : 1024,
        totalBytes: 2048,
        outputPath: status === 'completed' ? `D:\\Music\\歌曲 ${index}.mp3` : null,
        errorCode: null,
        errorMessage: null,
        createdAt: now,
        updatedAt: now
      }))
    }
    try {
      database.saveDownloadGroup(group)

      const recovered = database.listRecoverableGroups()

      expect(recovered).toHaveLength(1)
      expect(recovered[0]?.tasks.map((task) => task.status).sort()).toEqual(['completed', 'downloading'])
    } finally {
      database.close()
    }
  })
})
