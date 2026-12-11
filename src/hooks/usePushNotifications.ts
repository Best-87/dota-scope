// Re-export shared notification context hook and types
export {
  useNotifications as usePushNotifications,
  resolveNotificationRoute,
  type NotifPermission,
  type DotaNotification,
  type NotificationPreferences,
  type NotificationContextValue,
} from '../context/NotificationContext';

export { default } from '../context/NotificationContext';
