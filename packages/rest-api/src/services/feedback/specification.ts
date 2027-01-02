import {HttpApi, HttpApiEndpoint, HttpApiGroup} from '@effect/platform/index'
import {
  NotFoundError,
  RateLimitedError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {CommonHeaders} from '../../commonHeaders'
import {MaxExpectedDailyCall} from '../../MaxExpectedDailyCountAnnotation'
import {RateLimitingMiddleware} from '../../rateLimititing'
import {SubmitFeedbackRequest} from './contracts'

export const SubmitFeedbackEndpoint = HttpApiEndpoint.post(
  'submitFeedback',
  '/api/v1/feedback/submit'
)
  .setHeaders(CommonHeaders)
  .setPayload(SubmitFeedbackRequest)
  .annotate(MaxExpectedDailyCall, 10)

export const FeedbackApiSpecification = HttpApi.make('Feedback service')
  .addError(RateLimitedError)
  .add(
    HttpApiGroup.make('root', {topLevel: true})
      .add(SubmitFeedbackEndpoint)
      .middlewareEndpoints(RateLimitingMiddleware)
  )
  .addError(NotFoundError, {status: 404})
  .addError(UnexpectedServerError, {status: 500})
