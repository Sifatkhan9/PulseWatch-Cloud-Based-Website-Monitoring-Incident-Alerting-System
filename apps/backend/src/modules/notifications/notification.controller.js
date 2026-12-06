import { sendResponse } from '../../utils/apiResponse.js';
import {
  createTestEmailNotification,
  getNotificationById,
  getOrCreateNotificationPreferences,
  listNotifications,
  updateNotificationPreferences,
} from './notification.service.js';

export async function getPreferencesHandler(req, res, next) {
  try {
    const preferences = await getOrCreateNotificationPreferences(req.user.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Notification preferences retrieved successfully',
      data: { preferences },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updatePreferencesHandler(req, res, next) {
  try {
    const preferences = await updateNotificationPreferences(req.user.id, req.body);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Notification preferences updated successfully',
      data: { preferences },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listNotificationsHandler(req, res, next) {
  try {
    const result = await listNotifications(req.user.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Notifications retrieved successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getNotificationByIdHandler(req, res, next) {
  try {
    const notification = await getNotificationById(req.user.id, req.params.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Notification retrieved successfully',
      data: { notification },
    });
  } catch (error) {
    return next(error);
  }
}

export async function sendTestEmailHandler(req, res, next) {
  try {
    const result = await createTestEmailNotification(req.user);
    return sendResponse(res, {
      statusCode: 202,
      success: true,
      message: `Test email queued for delivery via ${result.provider}`,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
