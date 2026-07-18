import { EventEmitter } from 'node:events'
import {
  downloadGroupSchema,
  type DownloadGroup,
  type DownloadTask
} from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'
import type { AppDatabase } from '../storage/database.js'

export interface QueueExecutionResult {
  outputPath: string
  receivedBytes: number
  totalBytes: number | null
  skipped?: boolean
}

export interface QueueExecutor {
  execute(
    task: DownloadTask,
    signal: AbortSignal,
    onProgress: (receivedBytes: number, totalBytes: number | null) => void
  ): Promise<QueueExecutionResult>
}

export interface QueueManagerOptions {
  autoStart?: boolean
}

export class QueueManager {
  private readonly groups = new Map<string, DownloadGroup>()
  private readonly running = new Map<string, AbortController>()
  private readonly desiredAbortStatus = new Map<string, 'paused' | 'cancelled'>()
  private readonly events = new EventEmitter()
  private readonly idleWaiters = new Set<() => void>()
  private concurrency: number
  private pumpScheduled = false
  private started: boolean

  constructor(
    private readonly database: AppDatabase,
    private readonly executor: QueueExecutor,
    concurrency = 3,
    options: QueueManagerOptions = {}
  ) {
    this.concurrency = validateConcurrency(concurrency)
    this.started = options.autoStart !== false
    for (const recoveredGroup of database.listRecoverableGroups()) {
      const restored = {
        ...recoveredGroup,
        tasks: recoveredGroup.tasks.map((task) => ({
          ...task,
          status: isInterruptedStatus(task.status) ? ('queued' as const) : task.status,
          updatedAt: new Date().toISOString()
        }))
      }
      this.groups.set(restored.id, restored)
      this.database.saveDownloadGroup(restored)
    }
    if (this.started) this.schedulePump()
  }

  getGroups(): DownloadGroup[] {
    return Array.from(this.groups.values()).map((group) => structuredClone(group))
  }

  findTask(taskId: string): DownloadTask | null {
    const located = this.locateTask(taskId)
    return located ? structuredClone(located.task) : null
  }

  addGroup(group: DownloadGroup): void {
    const parsed = downloadGroupSchema.safeParse(group)
    if (!parsed.success) throw new AppError('INVALID_INPUT', '下载任务组数据无效')
    if (this.groups.has(parsed.data.id)) throw new AppError('INVALID_INPUT', '下载任务组已经存在')
    this.groups.set(parsed.data.id, parsed.data)
    this.database.saveDownloadGroup(parsed.data)
    this.emitChange()
    this.schedulePump()
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.schedulePump()
  }

  updateConcurrency(concurrency: number): void {
    this.concurrency = validateConcurrency(concurrency)
    this.schedulePump()
  }

  pauseTask(taskId: string): void {
    const located = this.requireTask(taskId)
    if (located.task.status === 'queued') {
      this.updateTask(located.group, located.task, { status: 'paused' })
      return
    }
    const controller = this.running.get(taskId)
    if (controller) {
      this.desiredAbortStatus.set(taskId, 'paused')
      controller.abort()
    }
  }

  resumeTask(taskId: string): void {
    const located = this.requireTask(taskId)
    if (located.task.status !== 'paused') return
    this.updateTask(located.group, located.task, {
      status: 'queued',
      errorCode: null,
      errorMessage: null
    })
    this.schedulePump()
  }

  cancelTask(taskId: string): void {
    const located = this.requireTask(taskId)
    if (located.task.status === 'queued' || located.task.status === 'paused' || located.task.status === 'failed') {
      this.updateTask(located.group, located.task, { status: 'cancelled' })
      return
    }
    const controller = this.running.get(taskId)
    if (controller) {
      this.desiredAbortStatus.set(taskId, 'cancelled')
      controller.abort()
    }
  }

  prioritizeTask(taskId: string): void {
    const located = this.requireTask(taskId)
    if (located.task.status !== 'queued') return
    const maximumPriority = Math.max(
      0,
      ...Array.from(this.groups.values()).flatMap((group) => group.tasks.map((task) => task.priority))
    )
    this.updateTask(located.group, located.task, { priority: maximumPriority + 1 })
    this.schedulePump()
  }

  retryFailed(groupId?: string): void {
    let changed = false
    for (const group of this.groups.values()) {
      if (groupId && group.id !== groupId) continue
      for (const task of group.tasks) {
        if (task.status !== 'failed') continue
        Object.assign(task, {
          status: 'queued' as const,
          errorCode: null,
          errorMessage: null,
          updatedAt: new Date().toISOString()
        })
        changed = true
      }
      if (changed) this.database.saveDownloadGroup(group)
    }
    if (changed) {
      this.emitChange()
      this.schedulePump()
    }
  }

  onChange(listener: (groups: DownloadGroup[]) => void): () => void {
    this.events.on('change', listener)
    return () => this.events.off('change', listener)
  }

  async waitForIdle(): Promise<void> {
    if (this.isIdle()) return
    await new Promise<void>((resolve) => this.idleWaiters.add(resolve))
  }

  private schedulePump(): void {
    if (!this.started) return
    if (this.pumpScheduled) return
    this.pumpScheduled = true
    queueMicrotask(() => {
      this.pumpScheduled = false
      this.pump()
    })
  }

  private pump(): void {
    while (this.running.size < this.concurrency) {
      const next = this.nextQueuedTask()
      if (!next) break
      const controller = new AbortController()
      this.running.set(next.task.id, controller)
      void this.executeTask(next.group, next.task, controller)
    }
    this.resolveIdleWaitersIfNeeded()
  }

  private async executeTask(
    group: DownloadGroup,
    task: DownloadTask,
    controller: AbortController
  ): Promise<void> {
    this.updateTask(group, task, { status: 'resolving' })
    this.updateTask(group, task, { status: 'downloading' })
    try {
      const result = await this.executor.execute(task, controller.signal, (receivedBytes, totalBytes) => {
        Object.assign(task, { receivedBytes, totalBytes, updatedAt: new Date().toISOString() })
        this.database.saveDownloadGroup(group)
        this.emitChange()
      })
      this.updateTask(group, task, {
        status: result.skipped ? 'skipped' : 'completed',
        outputPath: result.outputPath,
        receivedBytes: result.receivedBytes,
        totalBytes: result.totalBytes,
        errorCode: null,
        errorMessage: null
      })
    } catch (error) {
      const desiredStatus = this.desiredAbortStatus.get(task.id)
      if (desiredStatus) {
        this.updateTask(group, task, { status: desiredStatus })
      } else {
        this.updateTask(group, task, {
          status: 'failed',
          outputPath:
            error instanceof AppError && error.details.outputPath
              ? error.details.outputPath
              : task.outputPath,
          errorCode: error instanceof AppError ? error.code : 'DOWNLOAD_FAILED',
          errorMessage: error instanceof Error ? error.message : '下载失败'
        })
      }
    } finally {
      this.desiredAbortStatus.delete(task.id)
      this.running.delete(task.id)
      this.schedulePump()
    }
  }

  private nextQueuedTask(): { group: DownloadGroup; task: DownloadTask } | null {
    const candidates = Array.from(this.groups.values()).flatMap((group) =>
      group.tasks
        .filter((task) => task.status === 'queued' && !this.running.has(task.id))
        .map((task) => ({ group, task }))
    )
    candidates.sort((left, right) => {
      if (left.task.priority !== right.task.priority) return right.task.priority - left.task.priority
      return left.task.createdAt.localeCompare(right.task.createdAt) || left.task.id.localeCompare(right.task.id)
    })
    return candidates[0] ?? null
  }

  private locateTask(taskId: string): { group: DownloadGroup; task: DownloadTask } | null {
    for (const group of this.groups.values()) {
      const task = group.tasks.find((candidate) => candidate.id === taskId)
      if (task) return { group, task }
    }
    return null
  }

  private requireTask(taskId: string): { group: DownloadGroup; task: DownloadTask } {
    const located = this.locateTask(taskId)
    if (!located) throw new AppError('NOT_FOUND', '下载任务不存在')
    return located
  }

  private updateTask(
    group: DownloadGroup,
    task: DownloadTask,
    changes: Partial<DownloadTask>
  ): void {
    Object.assign(task, changes, { updatedAt: new Date().toISOString() })
    this.database.saveDownloadGroup(group)
    this.emitChange()
  }

  private emitChange(): void {
    this.events.emit('change', this.getGroups())
  }

  private isIdle(): boolean {
    return this.running.size === 0 && !Array.from(this.groups.values()).some((group) =>
      group.tasks.some((task) => task.status === 'queued')
    )
  }

  private resolveIdleWaitersIfNeeded(): void {
    if (!this.isIdle()) return
    for (const resolve of this.idleWaiters) resolve()
    this.idleWaiters.clear()
  }
}

function validateConcurrency(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 6) {
    throw new AppError('INVALID_INPUT', '并发数必须位于 1 到 6')
  }
  return value
}

function isInterruptedStatus(status: DownloadTask['status']): boolean {
  return ['resolving', 'downloading', 'verifying'].includes(status)
}
