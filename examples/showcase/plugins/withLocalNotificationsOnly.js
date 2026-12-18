const { withEntitlementsPlist, withInfoPlist } = require('expo/config-plugins')

/**
 * expo-notifications asks for push notifications, and expo-calendar for
 * reminders. The app uses neither: its timers are local notifications, and it
 * only reads calendar events. The push entitlement would also need a
 * provisioning profile with push enabled.
 */
module.exports = function withLocalNotificationsOnly(config) {
  config = withEntitlementsPlist(config, (mod) => {
    delete mod.modResults['aps-environment']
    return mod
  })
  return withInfoPlist(config, (mod) => {
    delete mod.modResults.NSRemindersUsageDescription
    delete mod.modResults.NSRemindersFullAccessUsageDescription
    return mod
  })
}
