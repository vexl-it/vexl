import {RedisNamespacePrefixConfig} from '@vexl-next/server-utils/src/commonConfigs'
import {Config, Schema} from 'effect'
import {RegionalOfferCount} from '../db/OfferDbService/queries/createQueryActiveOffersPerCountry'

export const RegionalOfferCounts = Schema.Array(RegionalOfferCount)

export const regionalOfferCountsKey = RedisNamespacePrefixConfig.pipe(
  Config.map((prefix) => `${prefix}:offerService:regionalOfferCounts`)
)
