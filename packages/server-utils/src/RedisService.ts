import {type UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {
  Array,
  Context,
  Effect,
  Layer,
  Option,
  Schema,
  type ParseResult,
} from 'effect'
import {
  isNonEmptyReadonlyArray,
  type NonEmptyArray,
  type NonEmptyReadonlyArray,
} from 'effect/Array'
import {NoSuchElementException} from 'effect/Cause'
import {RedisConnectionService} from './RedisConnection'

export class RedisError extends Schema.TaggedError<RedisError>('RedisError')(
  'RedisError',
  {
    cause: Schema.Unknown,
  }
) {}

export interface RedisOperations {
  get: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string
  ) => Effect.Effect<
    A,
    ParseResult.ParseError | RedisError | NoSuchElementException,
    R
  >

  set: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    value: A,
    opts?: {expiresAt?: UnixMilliseconds}
  ) => Effect.Effect<void, ParseResult.ParseError | RedisError, R>

  setIfNotExists: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    value: A,
    opts?: {expiresAt?: UnixMilliseconds}
  ) => Effect.Effect<boolean, ParseResult.ParseError | RedisError, R>

  insertToSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    values: NonEmptyArray<A>,
    opts?: {expiresAt?: UnixMilliseconds}
  ) => Effect.Effect<void, ParseResult.ParseError | RedisError, R>

  deleteFromSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    values: NonEmptyArray<A>
  ) => Effect.Effect<void, ParseResult.ParseError | RedisError, R>

  readAndDeleteSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string
  ) => Effect.Effect<
    readonly A[],
    ParseResult.ParseError | RedisError | NoSuchElementException,
    R
  >

  getSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string
  ) => Effect.Effect<
    readonly [A, ...A[]],
    ParseResult.ParseError | RedisError | NoSuchElementException,
    R
  >

  setExpiresAt: (
    key: string,
    expiresAt: UnixMilliseconds
  ) => Effect.Effect<void, RedisError | NoSuchElementException>

  exists: (key: string) => Effect.Effect<boolean, RedisError>

  isInSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    value: A
  ) => Effect.Effect<boolean, ParseResult.ParseError | RedisError, R>

  /** Resolves to `true` only for the one caller that actually removed the key. */
  delete: (key: string) => Effect.Effect<boolean, RedisError, never>
  addIntoSortedSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    value: A,
    score: number
  ) => Effect.Effect<void, ParseResult.ParseError | RedisError, R>

  getSortedSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    order: 'asc' | 'desc'
  ) => Effect.Effect<readonly A[], ParseResult.ParseError | RedisError, R>

  clearSortedSet: (key: string) => Effect.Effect<void, RedisError>

  /** Keeps only the `maxCount` highest-scored members of a sorted set. */
  trimSortedSetToNewest: (
    key: string,
    maxCount: number
  ) => Effect.Effect<void, RedisError>

  removeFromSortedSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    values: NonEmptyArray<A>
  ) => Effect.Effect<void, ParseResult.ParseError | RedisError, R>

  getAndDropSortedSet: <A, I, R>(
    schema: Schema.Schema<A, I, R>
  ) => (
    key: string,
    order: 'asc' | 'desc'
  ) => Effect.Effect<readonly A[], ParseResult.ParseError | RedisError, R>
}

export class RedisService extends Context.Tag('RedisService')<
  RedisService,
  RedisOperations
>() {
  static readonly Live = Layer.effect(
    RedisService,
    Effect.gen(function* (_) {
      const redisClient = yield* _(RedisConnectionService)

      const setExpiresAt: RedisOperations['setExpiresAt'] = (
        key: string,
        expiresAt: UnixMilliseconds
      ) =>
        Effect.tryPromise({
          try: async () => await redisClient.pexpireat(key, expiresAt),
          catch: (e) => new RedisError({cause: e}),
        }).pipe(
          Effect.filterOrFail(
            (result) => result === 1,
            () => new NoSuchElementException()
          ),
          Effect.asVoid
        )

      const getString = (
        key: string
      ): Effect.Effect<string, RedisError | NoSuchElementException> =>
        Effect.async<string, RedisError | NoSuchElementException>((cb) => {
          void redisClient.get(key, (err, res) => {
            if (err) cb(Effect.fail(new RedisError({cause: err})))
            else if (!res) cb(Effect.fail(new NoSuchElementException()))
            else cb(Effect.succeed(res))
          })
        }).pipe(
          Effect.catchAllDefect((e) =>
            Effect.zipRight(
              Effect.logError('Error while reading redis', e),
              Effect.fail(new RedisError({cause: e}))
            )
          ),
          Effect.withSpan('Redis get')
        )

      const setString = (
        key: string,
        value: string,
        expiresAt?: UnixMilliseconds
      ): Effect.Effect<void, RedisError> => {
        // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
        return Effect.async<void, RedisError>((cb) => {
          void redisClient.set(key, value, 'PXAT', expiresAt ?? -1, (err) => {
            if (err) cb(Effect.fail(new RedisError({cause: err})))
            else cb(Effect.succeed(Effect.void))
          })
        }).pipe(
          Effect.catchAllDefect((e) =>
            Effect.zipRight(
              Effect.logError('Error while writing to redis', e),
              Effect.fail(new RedisError({cause: e}))
            )
          ),
          Effect.withSpan('Redis set', {attributes: {expiresAt}})
        )
      }

      const setStringIfNotExists = (
        key: string,
        value: string,
        expiresAt?: UnixMilliseconds
      ): Effect.Effect<boolean, RedisError> =>
        Effect.tryPromise({
          try: async () => {
            const result =
              expiresAt === undefined
                ? await redisClient.set(key, value, 'NX')
                : await redisClient.set(key, value, 'PXAT', expiresAt, 'NX')

            return result === 'OK'
          },
          catch: (e) => new RedisError({cause: e}),
        }).pipe(
          Effect.withSpan('Redis set if not exists', {
            attributes: {expiresAt},
          })
        )

      const deleteKey = (key: string): Effect.Effect<boolean, RedisError> =>
        Effect.tryPromise({
          try: async () => (await redisClient.del(key)) === 1,
          catch: (e) => new RedisError({cause: e}),
        }).pipe(Effect.withSpan('Redis delete'))

      const insertToSet = (
        key: string,
        value: readonly string[],
        expiresAt?: UnixMilliseconds
      ): Effect.Effect<void, RedisError> => {
        const addToSet = Effect.tryPromise({
          try: async () => {
            await redisClient.sadd(key, ...value)
          },
          catch: (e) => new RedisError({cause: e}),
        })

        const setExpiration =
          expiresAt !== undefined
            ? Effect.tryPromise({
                try: async () => await redisClient.pexpireat(key, expiresAt),
                catch: (e) => new RedisError({cause: e}),
              }).pipe(Effect.asVoid)
            : Effect.void

        return addToSet.pipe(
          Effect.flatMap(() => setExpiration),
          Effect.withSpan('Redis insertToSet', {attributes: {expiresAt}})
        )
      }

      const deleteFromSet = (
        key: string,
        value: readonly string[]
      ): Effect.Effect<void, RedisError> => {
        const removeFromSet = Effect.tryPromise({
          try: async () => {
            await redisClient.srem(key, ...value)
          },
          catch: (e) => new RedisError({cause: e}),
        })

        return removeFromSet.pipe(Effect.withSpan('Redis deleteFromSet'))
      }

      const decodeListResult = Schema.decodeUnknownOption(
        Schema.NullishOr(Schema.Array(Schema.String))
      )

      const isInSet = (
        key: string,
        value: string
      ): Effect.Effect<boolean, RedisError> =>
        Effect.async<boolean, RedisError>((cb) => {
          void redisClient.sismember(key, value, (err, res) => {
            if (err) {
              cb(Effect.fail(new RedisError({cause: err})))
            } else {
              cb(Effect.succeed(res === 1))
            }
          })
        }).pipe(Effect.withSpan('Redis isInSet'))

      const getSetMembers = (
        key: string
      ): Effect.Effect<
        Option.Option<NonEmptyReadonlyArray<string>>,
        RedisError
      > =>
        Effect.tryPromise({
          try: async () => await redisClient.smembers(key),
          catch: (e) => new RedisError({cause: e}),
        }).pipe(
          Effect.flatMap((res) => {
            const listData = decodeListResult(res)

            if (Option.isNone(listData)) {
              return Effect.fail(
                new RedisError({
                  cause: new Error('Unable to decode list data'),
                })
              )
            }

            return Effect.succeed(
              listData.value && isNonEmptyReadonlyArray(listData.value)
                ? Option.some(listData.value)
                : Option.none()
            )
          }),
          Effect.withSpan('Redis getSetMembers')
        )

      const readAndDeleteSet = (
        key: string
      ): Effect.Effect<Option.Option<readonly string[]>, RedisError> =>
        Effect.async<Option.Option<readonly string[]>, RedisError>((cb) => {
          void redisClient
            .multi()
            .smembers(key)
            .del(key)
            .exec((err, res) => {
              const listResult = res?.[0]

              if (!listResult) {
                cb(Effect.fail(new RedisError({cause: new Error('No result')})))
                return
              }

              const [listError, listDataUnknown] = listResult
              const listData = decodeListResult(listDataUnknown)

              if (err ?? listError) {
                cb(Effect.fail(new RedisError({cause: err ?? listError})))
              } else if (Option.isNone(listData)) {
                cb(
                  Effect.fail(
                    new RedisError({
                      cause: new Error('Unable to decode list data'),
                    })
                  )
                )
              } else {
                cb(
                  Effect.succeed(
                    listData.value && listData.value.length > 0
                      ? Option.some(listData.value)
                      : Option.none()
                  )
                )
              }
            })
        }).pipe(Effect.withSpan('Redis readAndDeleteList'))

      const addIntoSortedSet = (
        key: string,
        value: string,
        score: number
      ): Effect.Effect<void, RedisError> =>
        Effect.tryPromise({
          try: async () => {
            await redisClient.zadd(key, score, value)
          },
          catch: (e) => new RedisError({cause: e}),
        }).pipe(
          Effect.withSpan('Redis addIntoSortedSet', {attributes: {score}})
        )

      const getSortedSet = (
        key: string,
        order: 'asc' | 'desc'
      ): Effect.Effect<string[], RedisError> =>
        Effect.tryPromise({
          try: async () =>
            order === 'asc'
              ? await redisClient.zrange(key, 0, -1)
              : await redisClient.zrevrange(key, 0, -1),
          catch: (e) => new RedisError({cause: e}),
        }).pipe(Effect.withSpan('Redis getSortedSet', {attributes: {order}}))

      const clearSortedSet = (key: string): Effect.Effect<void, RedisError> =>
        Effect.tryPromise({
          try: async () => {
            await redisClient.del(key)
          },
          catch: (e) => new RedisError({cause: e}),
        }).pipe(Effect.withSpan('Redis clearSortedSet'))

      const trimSortedSetToNewest = (
        key: string,
        maxCount: number
      ): Effect.Effect<void, RedisError> =>
        Effect.tryPromise({
          try: async () => {
            await redisClient.zremrangebyrank(key, 0, -maxCount - 1)
          },
          catch: (e) => new RedisError({cause: e}),
        }).pipe(
          Effect.withSpan('Redis trimSortedSetToNewest', {
            attributes: {maxCount},
          })
        )

      const removeFromSortedSet = (
        key: string,
        values: readonly string[]
      ): Effect.Effect<void, RedisError> =>
        Effect.tryPromise({
          try: async () => {
            await redisClient.zrem(key, ...values)
          },
          catch: (e) => new RedisError({cause: e}),
        }).pipe(Effect.withSpan('Redis removeFromSortedSet'))

      const getAndDropSortedSet = (
        key: string,
        order: 'asc' | 'desc'
      ): Effect.Effect<readonly string[], RedisError> =>
        Effect.tryPromise({
          try: async () => {
            const multi = redisClient.multi()
            if (order === 'asc') {
              multi.zrange(key, 0, -1)
            } else {
              multi.zrevrange(key, 0, -1)
            }
            multi.del(key)
            const res = await multi.exec()

            const listResult = res?.[0]
            if (!listResult) {
              return []
            }

            const [listError, listDataUnknown] = listResult
            if (listError) {
              throw listError
            }

            const listData = decodeListResult(listDataUnknown)
            return Option.isSome(listData) ? (listData.value ?? []) : []
          },
          catch: (e) => new RedisError({cause: e}),
        }).pipe(
          Effect.withSpan('Redis getAndDropSortedSet', {
            attributes: {order},
          })
        )

      const toReturn: RedisOperations = {
        get: (schema) => {
          const decode = Schema.decode(Schema.parseJson(schema))

          return (key) => getString(key).pipe(Effect.flatMap(decode))
        },
        set: (schema) => {
          const encode = Schema.encode(Schema.parseJson(schema))

          return (key, value, opts) =>
            encode(value).pipe(
              Effect.flatMap((encoded) =>
                setString(key, encoded, opts?.expiresAt)
              )
            )
        },
        setIfNotExists: (schema) => {
          const encode = Schema.encode(Schema.parseJson(schema))

          return (key, value, opts) =>
            encode(value).pipe(
              Effect.flatMap((encoded) =>
                setStringIfNotExists(key, encoded, opts?.expiresAt)
              )
            )
        },
        setExpiresAt,
        exists: (key) =>
          Effect.tryPromise({
            try: async () => (await redisClient.exists(key)) === 1,
            catch: (e) => new RedisError({cause: e}),
          }),
        isInSet: (schema) => {
          const encode = Schema.encode(Schema.parseJson(schema))
          return (key, value) =>
            encode(value).pipe(
              Effect.flatMap((encoded) => isInSet(key, encoded))
            )
        },
        insertToSet: (schema) => {
          const encode = Schema.encode(Schema.Array(Schema.parseJson(schema)))
          return (key, values, opts) =>
            encode(values).pipe(
              Effect.flatMap((encoded) =>
                insertToSet(key, encoded, opts?.expiresAt)
              )
            )
        },
        deleteFromSet: (schema) => {
          const encode = Schema.encode(Schema.Array(Schema.parseJson(schema)))
          return (key, values) =>
            encode(values).pipe(
              Effect.flatMap((encoded) => deleteFromSet(key, encoded))
            )
        },
        readAndDeleteSet: (schema) => {
          const decode = Schema.decode(Schema.Array(Schema.parseJson(schema)))
          return (key) =>
            readAndDeleteSet(key).pipe(Effect.flatten, Effect.flatMap(decode))
        },
        getSet: (schema) => {
          const decode = Schema.decode(Schema.Array(Schema.parseJson(schema)))
          return (key) =>
            getSetMembers(key).pipe(
              Effect.flatten,
              Effect.flatMap(decode),
              Effect.filterOrFail(Array.isNonEmptyReadonlyArray)
            )
        },
        delete: deleteKey,
        addIntoSortedSet: (schema) => {
          const encode = Schema.encode(Schema.parseJson(schema))
          return (key, value, score) =>
            encode(value).pipe(
              Effect.flatMap((encoded) => addIntoSortedSet(key, encoded, score))
            )
        },
        getSortedSet: (schema) => {
          const decode = Schema.decode(Schema.Array(Schema.parseJson(schema)))
          return (key, order) =>
            getSortedSet(key, order).pipe(Effect.flatMap(decode))
        },
        clearSortedSet,
        trimSortedSetToNewest,
        removeFromSortedSet: (schema) => {
          const encode = Schema.encode(Schema.Array(Schema.parseJson(schema)))
          return (key, values) =>
            encode(values).pipe(
              Effect.flatMap((encoded) => removeFromSortedSet(key, encoded))
            )
        },
        getAndDropSortedSet: (schema) => {
          const decode = Schema.decode(Schema.Array(Schema.parseJson(schema)))
          return (key, order) =>
            getAndDropSortedSet(key, order).pipe(Effect.flatMap(decode))
        },
      }

      return toReturn
    })
  )
}
