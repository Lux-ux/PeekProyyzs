import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'
import {
  downloadGroupSchema,
  type DownloadGroup,
  updateSettingsInputSchema,
  type UpdateSettingsInput
} from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'
import type { StoredSource, StoredSourceVersion } from '../source-management/types.js'

export interface AppSettings {
  concurrency: number
  batchDirectory: string | null
  musicSdkDirectory: string
}

const defaultSettings: AppSettings = {
  concurrency: 3,
  batchDirectory: null,
  musicSdkDirectory: 'D:\\Program Files\\PeekPro\\data\\musicSdk'
}

interface SettingsRow {
  value: string
}

interface GroupRow {
  id: string
  title: string
  mode: 'single' | 'batch'
  created_at: string
}

interface TaskRow {
  id: string
  group_id: string
  track_json: string
  quality: DownloadGroup['tasks'][number]['quality']
  save_mode: DownloadGroup['tasks'][number]['saveMode']
  target_directory: string
  status: DownloadGroup['tasks'][number]['status']
  priority: number
  received_bytes: number
  total_bytes: number | null
  output_path: string | null
  error_code: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

interface SourceRow {
  id: string
  name: string
  origin: StoredSource['origin']
  origin_value: string
  enabled: number
  hash: string
  version: string | null
  source_ids_json: string
  qualities_json: string
  script: string
  last_tested_at: string | null
  latency_ms: number | null
  last_error: string | null
  created_at: string
  updated_at: string
}

interface SourceVersionRow {
  id: string
  source_id: string
  hash: string
  version: string | null
  script: string
  created_at: string
}

export class AppDatabase {
  private readonly database: Database.Database

  constructor(databasePath: string) {
    if (!databasePath.trim()) throw new AppError('STORAGE_ERROR', '数据库路径不能为空')
    mkdirSync(dirname(databasePath), { recursive: true })
    this.database = new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    this.database.pragma('foreign_keys = ON')
    this.migrate()
  }

  close(): void {
    this.database.close()
  }

  integrityCheck(): boolean {
    const rows = this.database.pragma('integrity_check') as Array<{ integrity_check: string }>
    return rows.length === 1 && rows[0]?.integrity_check === 'ok'
  }

  getSettings(): AppSettings {
    const row = this.database
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('app') as SettingsRow | undefined

    if (!row) return { ...defaultSettings }
    try {
      const value = JSON.parse(row.value) as unknown
      const parsed = updateSettingsInputSchema.safeParse(value)
      if (!parsed.success) throw new Error('invalid settings')
      return { ...defaultSettings, ...parsed.data }
    } catch (error) {
      throw new AppError('STORAGE_ERROR', '设置数据损坏', { cause: error })
    }
  }

  updateSettings(input: UpdateSettingsInput): AppSettings {
    const parsed = updateSettingsInputSchema.safeParse(input)
    if (!parsed.success) {
      throw new AppError('INVALID_INPUT', '输入参数无效', { cause: parsed.error })
    }

    const nextSettings = { ...this.getSettings(), ...parsed.data }
    this.database
      .prepare(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('app', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(nextSettings), new Date().toISOString())
    return nextSettings
  }

  saveDownloadGroup(group: DownloadGroup): void {
    const parsedGroup = downloadGroupSchema.safeParse(group)
    if (!parsedGroup.success) {
      throw new AppError('INVALID_INPUT', '下载任务数据无效', { cause: parsedGroup.error })
    }

    const save = this.database.transaction((validatedGroup: DownloadGroup) => {
      this.database
        .prepare(
          `INSERT INTO download_groups (id, title, mode, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, mode = excluded.mode`
        )
        .run(
          validatedGroup.id,
          validatedGroup.title,
          validatedGroup.mode,
          validatedGroup.createdAt
        )

      const taskStatement = this.database.prepare(
        `INSERT INTO download_tasks (
          id, group_id, track_json, quality, save_mode, target_directory, status, priority,
          received_bytes, total_bytes, output_path, error_code, error_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          priority = excluded.priority,
          received_bytes = excluded.received_bytes,
          total_bytes = excluded.total_bytes,
          output_path = excluded.output_path,
          error_code = excluded.error_code,
          error_message = excluded.error_message,
          updated_at = excluded.updated_at`
      )

      for (const task of validatedGroup.tasks) {
        taskStatement.run(
          task.id,
          task.groupId,
          JSON.stringify(task.track),
          task.quality,
          task.saveMode,
          task.targetDirectory,
          task.status,
          task.priority,
          task.receivedBytes,
          task.totalBytes,
          task.outputPath,
          task.errorCode,
          task.errorMessage,
          task.createdAt,
          task.updatedAt
        )
      }
    })

    save(parsedGroup.data)
  }

  listRecoverableGroups(): DownloadGroup[] {
    return this.readDownloadGroups(true)
  }

  listAllGroups(): DownloadGroup[] {
    return this.readDownloadGroups(false)
  }

  private readDownloadGroups(recoverableOnly: boolean): DownloadGroup[] {
    const statusFilter = recoverableOnly
      ? "WHERE t.status NOT IN ('completed', 'cancelled', 'skipped')"
      : ''
    const groupRows = this.database
      .prepare(
        `SELECT DISTINCT g.id, g.title, g.mode, g.created_at
         FROM download_groups g
         INNER JOIN download_tasks t ON t.group_id = g.id
         ${statusFilter}
         ORDER BY g.created_at ASC, g.id ASC`
      )
      .all() as GroupRow[]
    const taskStatement = this.database.prepare(
      `SELECT * FROM download_tasks
       WHERE group_id = ?
       ORDER BY priority DESC, created_at ASC, id ASC`
    )

    return groupRows.map((groupRow) => {
      const taskRows = taskStatement.all(groupRow.id) as TaskRow[]
      const group = {
        id: groupRow.id,
        title: groupRow.title,
        mode: groupRow.mode,
        createdAt: groupRow.created_at,
        tasks: taskRows.map((taskRow) => ({
          id: taskRow.id,
          groupId: taskRow.group_id,
          track: JSON.parse(taskRow.track_json) as unknown,
          quality: taskRow.quality,
          saveMode: taskRow.save_mode,
          targetDirectory: taskRow.target_directory,
          status: taskRow.status,
          priority: taskRow.priority,
          receivedBytes: taskRow.received_bytes,
          totalBytes: taskRow.total_bytes,
          outputPath: taskRow.output_path,
          errorCode: taskRow.error_code,
          errorMessage: taskRow.error_message,
          createdAt: taskRow.created_at,
          updatedAt: taskRow.updated_at
        }))
      }
      const parsed = downloadGroupSchema.safeParse(group)
      if (!parsed.success) {
        throw new AppError('STORAGE_ERROR', '下载队列数据损坏', { cause: parsed.error })
      }
      return parsed.data
    })
  }

  saveSource(source: StoredSource): void {
    this.database
      .prepare(
        `INSERT INTO sources (
          id, name, origin, origin_value, enabled, hash, version, source_ids_json,
          qualities_json, script, last_tested_at, latency_ms, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          origin = excluded.origin,
          origin_value = excluded.origin_value,
          enabled = excluded.enabled,
          hash = excluded.hash,
          version = excluded.version,
          source_ids_json = excluded.source_ids_json,
          qualities_json = excluded.qualities_json,
          script = excluded.script,
          last_tested_at = excluded.last_tested_at,
          latency_ms = excluded.latency_ms,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at`
      )
      .run(
        source.id,
        source.name,
        source.origin,
        source.originValue,
        source.enabled ? 1 : 0,
        source.hash,
        source.version ?? null,
        JSON.stringify(source.sourceIds),
        JSON.stringify(source.qualities),
        source.script,
        source.lastTestedAt ?? null,
        source.latencyMs ?? null,
        source.lastError ?? null,
        source.createdAt,
        source.updatedAt
      )
  }

  listSources(): StoredSource[] {
    const rows = this.database.prepare('SELECT * FROM sources ORDER BY created_at ASC, id ASC').all() as SourceRow[]
    return rows.map((row) => this.mapSourceRow(row))
  }

  getSource(sourceId: string): StoredSource | null {
    const row = this.database.prepare('SELECT * FROM sources WHERE id = ?').get(sourceId) as
      | SourceRow
      | undefined
    return row ? this.mapSourceRow(row) : null
  }

  setSourceEnabled(sourceId: string, enabled: boolean): void {
    const result = this.database
      .prepare('UPDATE sources SET enabled = ?, updated_at = ? WHERE id = ?')
      .run(enabled ? 1 : 0, new Date().toISOString(), sourceId)
    if (result.changes === 0) throw new AppError('NOT_FOUND', '音源不存在')
  }

  deleteSource(sourceId: string): void {
    this.database.prepare('DELETE FROM sources WHERE id = ?').run(sourceId)
  }

  saveSourceVersion(version: StoredSourceVersion): void {
    this.database
      .prepare(
        `INSERT INTO source_versions (id, source_id, hash, version, script, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        version.id,
        version.sourceId,
        version.hash,
        version.version ?? null,
        version.script,
        version.createdAt
      )
  }

  getLatestSourceVersion(sourceId: string): StoredSourceVersion | null {
    const row = this.database
      .prepare(
        `SELECT * FROM source_versions WHERE source_id = ?
         ORDER BY created_at DESC, id DESC LIMIT 1`
      )
      .get(sourceId) as SourceVersionRow | undefined
    return row
      ? {
          id: row.id,
          sourceId: row.source_id,
          hash: row.hash,
          version: row.version ?? undefined,
          script: row.script,
          createdAt: row.created_at
        }
      : null
  }

  deleteSourceVersion(versionId: string): void {
    this.database.prepare('DELETE FROM source_versions WHERE id = ?').run(versionId)
  }

  private mapSourceRow(row: SourceRow): StoredSource {
    return {
      id: row.id,
      name: row.name,
      origin: row.origin,
      originValue: row.origin_value,
      enabled: row.enabled === 1,
      hash: row.hash,
      version: row.version ?? undefined,
      sourceIds: JSON.parse(row.source_ids_json) as string[],
      qualities: JSON.parse(row.qualities_json) as StoredSource['qualities'],
      script: row.script,
      lastTestedAt: row.last_tested_at ?? undefined,
      latencyMs: row.latency_ms ?? undefined,
      lastError: row.last_error ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  }

  private migrate(): void {
    const currentVersion = this.database.pragma('user_version', { simple: true }) as number
    if (currentVersion >= 1) return

    this.database.transaction(() => {
      this.database.exec(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS download_groups (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          mode TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS download_tasks (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES download_groups(id) ON DELETE CASCADE,
          track_json TEXT NOT NULL,
          quality TEXT NOT NULL,
          save_mode TEXT NOT NULL,
          target_directory TEXT NOT NULL,
          status TEXT NOT NULL,
          priority INTEGER NOT NULL DEFAULT 0,
          received_bytes INTEGER NOT NULL DEFAULT 0,
          total_bytes INTEGER,
          output_path TEXT,
          error_code TEXT,
          error_message TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_download_tasks_group ON download_tasks(group_id);
        CREATE INDEX IF NOT EXISTS idx_download_tasks_status ON download_tasks(status);

        CREATE TABLE IF NOT EXISTS sources (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          origin TEXT NOT NULL,
          origin_value TEXT NOT NULL,
          enabled INTEGER NOT NULL,
          hash TEXT NOT NULL,
          version TEXT,
          source_ids_json TEXT NOT NULL,
          qualities_json TEXT NOT NULL,
          script TEXT NOT NULL,
          last_tested_at TEXT,
          latency_ms INTEGER,
          last_error TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS source_versions (
          id TEXT PRIMARY KEY,
          source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
          hash TEXT NOT NULL,
          version TEXT,
          script TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS source_health (
          source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
          platform_id TEXT NOT NULL,
          quality TEXT NOT NULL,
          latency_ms INTEGER NOT NULL,
          checked_at TEXT NOT NULL,
          PRIMARY KEY (source_id, platform_id, quality)
        );

        CREATE TABLE IF NOT EXISTS download_history (
          task_id TEXT PRIMARY KEY,
          track_json TEXT NOT NULL,
          quality TEXT NOT NULL,
          output_path TEXT,
          status TEXT NOT NULL,
          completed_at TEXT NOT NULL
        );
      `)
      this.database.pragma('user_version = 1')
      this.database
        .prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
        .run('app', JSON.stringify(defaultSettings), new Date().toISOString())
    })()
  }
}
