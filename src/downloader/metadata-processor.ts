import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { extname } from 'node:path'
import { rename, rm, writeFile } from 'node:fs/promises'
import type { MusicTrack } from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'

export interface WriteMetadataInput {
  audioPath: string
  track: MusicTrack
  coverData?: Uint8Array
}

export async function writeLrcFile(audioPath: string, lyric: string): Promise<string> {
  if (!audioPath.trim()) throw new AppError('INVALID_INPUT', '音频路径不能为空')
  if (!lyric.trim()) throw new AppError('INVALID_INPUT', '歌词内容不能为空')
  const extension = extname(audioPath)
  const lrcPath = extension ? audioPath.slice(0, -extension.length) + '.lrc' : `${audioPath}.lrc`
  const temporaryPath = `${lrcPath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, lyric, 'utf8')
  try {
    await rename(temporaryPath, lrcPath)
  } catch (error) {
    await rm(temporaryPath, { force: true })
    throw new AppError('STORAGE_ERROR', '歌词文件保存失败', { cause: error })
  }
  return lrcPath
}

export class MetadataProcessor {
  constructor(private readonly ffmpegExecutable: string) {
    if (!ffmpegExecutable.trim()) throw new AppError('INVALID_INPUT', 'ffmpeg 路径不能为空')
  }

  async writeMetadata(input: WriteMetadataInput): Promise<void> {
    const audioExtension = extname(input.audioPath) || '.mp3'
    const temporaryAudioPath = `${input.audioPath}.metadata-${randomUUID()}${audioExtension}`
    const backupPath = `${input.audioPath}.backup-${randomUUID()}`
    const coverPath = input.coverData
      ? `${input.audioPath}.cover-${randomUUID()}.jpg`
      : undefined

    try {
      if (coverPath && input.coverData) await writeFile(coverPath, input.coverData)
      const args = this.createArguments(input, temporaryAudioPath, coverPath)
      await runFfmpeg(this.ffmpegExecutable, args)

      await rename(input.audioPath, backupPath)
      try {
        await rename(temporaryAudioPath, input.audioPath)
      } catch (error) {
        await rename(backupPath, input.audioPath)
        throw error
      }
      await rm(backupPath, { force: true })
    } catch (error) {
      await rm(temporaryAudioPath, { force: true })
      throw new AppError('DOWNLOAD_FAILED', '歌曲信息写入失败，原音频已保留', { cause: error })
    } finally {
      if (coverPath) await rm(coverPath, { force: true })
    }
  }

  private createArguments(
    input: WriteMetadataInput,
    outputPath: string,
    coverPath?: string
  ): string[] {
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', input.audioPath]
    if (coverPath) args.push('-i', coverPath)
    args.push('-map', '0:a')
    if (coverPath) {
      args.push('-map', '1:v', '-disposition:v', 'attached_pic')
    }
    args.push('-c', 'copy', '-metadata', `title=${input.track.name}`)
    args.push('-metadata', `artist=${input.track.artist}`)
    if (input.track.album) args.push('-metadata', `album=${input.track.album}`)
    if (extname(input.audioPath).toLowerCase() === '.mp3') args.push('-id3v2_version', '3')
    args.push(outputPath)
    return args
  }
}

async function runFfmpeg(executable: string, args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const process = spawn(executable, args, { windowsHide: true, shell: false })
    let errorOutput = ''
    process.stderr.setEncoding('utf8')
    process.stderr.on('data', (chunk: string) => {
      if (errorOutput.length < 8_000) errorOutput += chunk
    })
    process.on('error', reject)
    process.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg 退出码 ${code ?? 'unknown'}: ${errorOutput}`))
    })
  })
}
