import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DownloadGroup, DownloadTask } from '../../src/shared/contracts.js'
import { QueueManager, type QueueExecutor } from '../../src/queue/queue-manager.js'
import { AppDatabase } from '../../src/storage/database.js'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createDatabase(): Promise<AppDatabase> {
  const directory = await mkdtemp(join(tmpdir(), 'peekpro-queue-'))
  temporaryDirectories.push(directory)
  return new AppDatabase(join(directory, 'app.db'))
}

function createGroup(count: number): DownloadGroup {
  const groupId = randomUUID()
  const now = new Date().toISOString()
  return {
    id: groupId,
    title: '批量任务',
    mode: 'batch',
    createdAt: now,
    tasks: Array.from({ length: count }, (_, index): DownloadTask => ({
      id: randomUUID(),
      groupId,
      track: {
        id: `song-${index}`,
        source: 'wy',
        name: `歌曲 ${index}`,
        artist: '歌手',
        qualities: ['128k'],
        raw: { songmid: index }
      },
      quality: '128k',
      saveMode: 'audio',
      targetDirectory: 'D:\\Music',
      status: 'queued',
      priority: 0,
      receivedBytes: 0,
      totalBytes: null,
      outputPath: null,
      errorCode: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now
    }))
  }
}

describe('QueueManager', () => {
  it('遵守并发上限并继续处理批量任务', async () => {
    const database = await createDatabase()
    let running = 0
    let maximumRunning = 0
    const executor: QueueExecutor = {
      async execute(task) {
        running += 1
        maximumRunning = Math.max(maximumRunning, running)
        await new Promise((resolve) => setTimeout(resolve, 30))
        running -= 1
        return { outputPath: `D:\\Music\\${task.track.name}.mp3`, receivedBytes: 100, totalBytes: 100 }
      }
    }
    const queue = new QueueManager(database, executor, 2)
    queue.addGroup(createGroup(5))

    await queue.waitForIdle()

    expect(maximumRunning).toBe(2)
    expect(queue.getGroups()[0]?.tasks.every((task) => task.status === 'completed')).toBe(true)
    database.close()
  })

  it('单项失败不会中断同组其他任务并可重试', async () => {
    const database = await createDatabase()
    const attempts = new Map<string, number>()
    const executor: QueueExecutor = {
      async execute(task) {
        const attempt = (attempts.get(task.id) ?? 0) + 1
        attempts.set(task.id, attempt)
        if (task.track.id === 'song-1' && attempt === 1) throw new Error('temporary')
        return { outputPath: `D:\\Music\\${task.track.name}.mp3`, receivedBytes: 100, totalBytes: 100 }
      }
    }
    const queue = new QueueManager(database, executor, 2)
    const group = createGroup(3)
    queue.addGroup(group)
    await queue.waitForIdle()

    expect(queue.getGroups()[0]?.tasks.map((task) => task.status)).toEqual([
      'completed',
      'failed',
      'completed'
    ])
    queue.retryFailed(group.id)
    await queue.waitForIdle()
    expect(queue.getGroups()[0]?.tasks.every((task) => task.status === 'completed')).toBe(true)
    database.close()
  })

  it('运行中的任务可以暂停并继续', async () => {
    const database = await createDatabase()
    const executor: QueueExecutor = {
      async execute(_task, signal) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 100)
          signal.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(new DOMException('aborted', 'AbortError'))
          })
        })
        return { outputPath: 'D:\\Music\\done.mp3', receivedBytes: 100, totalBytes: 100 }
      }
    }
    const queue = new QueueManager(database, executor, 1)
    const group = createGroup(1)
    const taskId = group.tasks[0]!.id
    queue.addGroup(group)
    await new Promise((resolve) => setTimeout(resolve, 20))

    queue.pauseTask(taskId)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(queue.findTask(taskId)?.status).toBe('paused')

    queue.resumeTask(taskId)
    await queue.waitForIdle()
    expect(queue.findTask(taskId)?.status).toBe('completed')
    database.close()
  })

  it('重启时把中断中的任务恢复为 queued', async () => {
    const database = await createDatabase()
    const group = createGroup(1)
    group.tasks[0]!.status = 'downloading'
    group.tasks[0]!.receivedBytes = 50
    database.saveDownloadGroup(group)
    const executor: QueueExecutor = {
      async execute() {
        return { outputPath: 'D:\\Music\\done.mp3', receivedBytes: 100, totalBytes: 100 }
      }
    }

    const queue = new QueueManager(database, executor, 1, { autoStart: false })
    expect(queue.getGroups()[0]?.tasks[0]?.status).toBe('queued')
    expect(queue.getGroups()[0]?.tasks[0]?.receivedBytes).toBe(50)
    database.close()
  })

  it('延迟启动时在显式 start 前不执行恢复任务', async () => {
    const database = await createDatabase()
    const group = createGroup(1)
    database.saveDownloadGroup(group)
    let executeCount = 0
    const executor: QueueExecutor = {
      async execute() {
        executeCount += 1
        return { outputPath: 'D:\\Music\\done.mp3', receivedBytes: 100, totalBytes: 100 }
      }
    }

    const queue = new QueueManager(database, executor, 1, { autoStart: false })
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(executeCount).toBe(0)

    queue.start()
    await queue.waitForIdle()
    expect(executeCount).toBe(1)
    database.close()
  })
})
