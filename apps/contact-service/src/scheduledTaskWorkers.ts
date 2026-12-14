import {makeRepeatingTaskLayer} from '@vexl-next/server-utils/src/repeatingTask'
import {Effect, Layer} from 'effect'
import {
  deactivateAndClearClubsCronConfig,
  deleteInactiveClubMembersCronConfig,
  processNewContentNotificationCronConfig,
  processUserInactivityCronConfig,
  reportActiveUsersCronConfig,
  reportGaugesCronConfig,
} from './configs'
import {checkForInactiveUsers} from './internalServer/routes/checkForInactiveUsers'
import {deactivateAndClearClubs} from './internalServer/routes/deactivateAndClearClubs'
import {queryAndReportNumberOfActiveUsers, reportGaugesTask} from './metrics'
import {UserNotificationService} from './services/UserNotificationService'

const processUserInactivityLayer = makeRepeatingTaskLayer({
  queueName: 'contact-service-process-user-inactivity',
  jobName: 'process_user_inactivity',
  cronPattern: processUserInactivityCronConfig,
  task: Effect.flatMap(UserNotificationService, (userNotificationService) =>
    userNotificationService.notifyUsersAboutInactivity()
  ),
})

const processNewContentNotificationLayer = makeRepeatingTaskLayer({
  queueName: 'contact-service-process-new-content-notification',
  jobName: 'process_new_content_notification',
  cronPattern: processNewContentNotificationCronConfig,
  task: Effect.flatMap(UserNotificationService, (userNotificationService) =>
    userNotificationService.notifyUsersAboutNewContent()
  ),
})

const deleteInactiveClubMembersLayer = makeRepeatingTaskLayer({
  queueName: 'contact-service-delete-inactive-club-members',
  jobName: 'delete_inactive_club_members',
  cronPattern: deleteInactiveClubMembersCronConfig,
  task: checkForInactiveUsers,
})

const deactivateAndClearClubsLayer = makeRepeatingTaskLayer({
  queueName: 'contact-service-deactivate-and-clear-clubs',
  jobName: 'deactivate_and_clear_clubs',
  cronPattern: deactivateAndClearClubsCronConfig,
  task: deactivateAndClearClubs,
})

const reportActiveUsersLayer = makeRepeatingTaskLayer({
  queueName: 'contact-service-report-active-users',
  jobName: 'report_active_users',
  cronPattern: reportActiveUsersCronConfig,
  task: queryAndReportNumberOfActiveUsers,
})

const reportGaugesLayer = makeRepeatingTaskLayer({
  queueName: 'contact-service-report-gauges',
  jobName: 'report_gauges',
  cronPattern: reportGaugesCronConfig,
  task: reportGaugesTask,
})

export const ScheduledTaskWorkersLayer = Layer.mergeAll(
  processUserInactivityLayer,
  processNewContentNotificationLayer,
  deleteInactiveClubMembersLayer,
  deactivateAndClearClubsLayer,
  reportActiveUsersLayer,
  reportGaugesLayer
)
