import type { SourceRecord } from '../shared/contracts.js'

export interface StoredSource extends SourceRecord {
  script: string
  createdAt: string
  updatedAt: string
}

export interface StoredSourceVersion {
  id: string
  sourceId: string
  hash: string
  version?: string
  script: string
  createdAt: string
}

export interface OnlineSourceUpdate {
  sourceId: string
  changed: boolean
  oldHash: string
  newHash: string
  oldVersion?: string
  newVersion?: string
  summary: string
}
