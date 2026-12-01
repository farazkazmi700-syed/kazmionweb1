import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { keywordSearch } from '@sellerscope/shared'
import type {
  KeywordLibrary,
  KeywordScope,
  KeywordSearch,
} from '@sellerscope/shared'
import { problem } from './http.js'
import { Database } from './infra.js'
import { KeywordsService } from './keywords.service.js'

type Tx = Prisma.TransactionClient
const absent = () =>
  problem(
    404,
    'KEYWORD_LIBRARY_NOT_FOUND',
    'This folder, list, or search is unavailable.',
  )
const conflict = () =>
  problem(409, 'KEYWORD_NAME_IN_USE', 'That name is already in use.')

@Injectable()
export class KeywordLibraryService {
  constructor(
    private readonly db: Database,
    private readonly keywords: KeywordsService,
  ) {}
  async library(userId: string): Promise<KeywordLibrary> {
    const [folders, lists, saved, tracked] = await Promise.all([
      this.db.keywordFolder.findMany({
        where: { userId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.db.keywordList.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          folderId: true,
          items: {
            orderBy: { addedAt: 'desc' },
            select: {
              keyword: {
                select: {
                  id: true,
                  normalized: true,
                  locale: true,
                  categoryKey: true,
                },
              },
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.db.savedKeywordSearch.findMany({
        where: { userId },
        select: { id: true, name: true, parameters: true },
        orderBy: { name: 'asc' },
      }),
      this.db.keywordAccess.findMany({
        where: {
          userId,
          tracked: true,
          keyword: { provider: this.keywords.source },
        },
        select: { keyword: { select: { id: true, normalized: true } } },
        orderBy: { keyword: { normalized: 'asc' } },
      }),
    ])
    return {
      folders,
      lists: lists.map(({ items, ...list }) => ({
        ...list,
        items: items.map(({ keyword }) => ({
          id: keyword.id,
          keyword: keyword.normalized,
          locale: keyword.locale,
          category: keyword.categoryKey,
        })),
      })),
      saved: saved.map((entry) => ({
        ...entry,
        parameters: keywordSearch.parse(entry.parameters),
      })),
      tracked: tracked.map(({ keyword }) => ({
        id: keyword.id,
        keyword: keyword.normalized,
      })),
    }
  }
  private async write<T>(operation: (tx: Tx) => Promise<T>) {
    try {
      return await this.db.$transaction(operation)
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw conflict()
        if (error.code === 'P2003' || error.code === 'P2025') throw absent()
      }
      throw error
    }
  }
  private async lockList(tx: Tx, userId: string, id: string) {
    const matched = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM keyword_lists WHERE "userId"=${userId}::uuid AND id=${id}::uuid FOR UPDATE`
    if (!matched.length) throw absent()
  }
  private async lockFolder(tx: Tx, userId: string, id: string) {
    const matched = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM keyword_folders WHERE "userId"=${userId}::uuid AND id=${id}::uuid FOR UPDATE`
    if (!matched.length) throw absent()
  }
  folder(userId: string, id: string | null, name: string) {
    return this.write((tx) =>
      id
        ? tx.keywordFolder.update({
            where: { userId_id: { userId, id } },
            data: { name },
            select: { id: true, name: true },
          })
        : tx.keywordFolder.create({
            data: { userId, name },
            select: { id: true, name: true },
          }),
    )
  }
  deleteFolder(userId: string, id: string) {
    return this.write(async (tx) => {
      await this.lockFolder(tx, userId, id)
      await tx.keywordList.updateMany({
        where: { userId, folderId: id },
        data: { folderId: null },
      })
      await tx.keywordFolder.delete({ where: { userId_id: { userId, id } } })
    })
  }
  list(
    userId: string,
    id: string | null,
    fields: { name?: string; folderId?: string | null },
  ) {
    return this.write(async (tx) => {
      if (fields.folderId) await this.lockFolder(tx, userId, fields.folderId)
      const select = { id: true, name: true, folderId: true }
      if (id)
        return tx.keywordList.update({
          where: { userId_id: { userId, id } },
          data: fields,
          select,
        })
      return tx.keywordList.create({
        data: { userId, name: fields.name!, folderId: fields.folderId },
        select,
      })
    })
  }
  async deleteList(userId: string, id: string) {
    if (
      !(await this.db.keywordList.deleteMany({ where: { userId, id } })).count
    )
      throw absent()
  }
  async add(userId: string, listId: string, keywordId: string) {
    await this.keywords.resolve(userId, keywordId)
    await this.write(async (tx) => {
      await this.lockList(tx, userId, listId)
      await tx.keywordListItem.createMany({
        data: [{ userId, listId, keywordId }],
        skipDuplicates: true,
      })
    })
  }
  async bulk(
    userId: string,
    listId: string,
    words: string[],
    scope: KeywordScope,
  ) {
    return this.write(async (tx) => {
      await this.lockList(tx, userId, listId)
      const data = []
      for (const word of [...new Set(words)].sort()) {
        const { id: keywordId } = await this.keywords.ensureKeyword(
          scope,
          word,
          tx,
        )
        await this.keywords.grant(userId, keywordId, tx)
        data.push({ userId, listId, keywordId })
      }
      return (
        await tx.keywordListItem.createMany({ data, skipDuplicates: true })
      ).count
    })
  }
  async remove(userId: string, listId: string, keywordId: string) {
    if (
      !(
        await this.db.keywordListItem.deleteMany({
          where: { userId, listId, keywordId },
        })
      ).count
    )
      throw absent()
  }
  move(userId: string, listId: string, keywordId: string, destination: string) {
    if (listId === destination)
      throw problem(422, 'KEYWORD_SAME_LIST', 'Choose a different list.')
    return this.write(async (tx) => {
      for (const id of [listId, destination].sort())
        await this.lockList(tx, userId, id)
      if (
        !(
          await tx.keywordListItem.deleteMany({
            where: { userId, listId, keywordId },
          })
        ).count
      )
        throw absent()
      await tx.keywordListItem.createMany({
        data: [{ userId, listId: destination, keywordId }],
        skipDuplicates: true,
      })
    })
  }
  save(userId: string, name: string, filter: KeywordSearch) {
    const { cursor, ...parameters } = filter
    void cursor
    return this.write((tx) =>
      tx.savedKeywordSearch.create({
        data: { userId, name, parameters },
        select: { id: true, name: true },
      }),
    )
  }
  async rerun(userId: string, id: string) {
    const record = await this.db.savedKeywordSearch.findFirst({
      where: { id, userId },
      select: { parameters: true },
    })
    if (!record) throw absent()
    const parameters = keywordSearch.parse(record.parameters)
    return {
      parameters,
      result: await this.keywords.search(userId, parameters),
    }
  }
  async renameSearch(userId: string, id: string, name: string) {
    await this.write(async (tx) => {
      if (
        !(
          await tx.savedKeywordSearch.updateMany({
            where: { id, userId },
            data: { name },
          })
        ).count
      )
        throw absent()
    })
  }

  async deleteSearch(userId: string, id: string) {
    if (
      !(await this.db.savedKeywordSearch.deleteMany({ where: { userId, id } }))
        .count
    )
      throw absent()
  }
}
