import { sendResponse } from '../../utils/apiResponse.js';
import {
  createAdvancedMonitor,
  deleteAdvancedMonitor,
  getAdvancedMonitorById,
  listAdvancedMonitorHistory,
  listAdvancedMonitors,
  triggerManualAdvancedCheck,
  updateAdvancedMonitor,
} from './advanced-monitor.service.js';

export function createAdvancedMonitorHandlers(monitoringType) {
  return {
    createHandler: async (req, res, next) => {
      try {
        const monitor = await createAdvancedMonitor(req.user.id, monitoringType, req.body);
        return sendResponse(res, {
          statusCode: 201,
          success: true,
          message: `${monitoringType} monitor created successfully`,
          data: monitor,
        });
      } catch (error) {
        return next(error);
      }
    },

    listHandler: async (req, res, next) => {
      try {
        const items = await listAdvancedMonitors(req.user.id, monitoringType);
        return sendResponse(res, {
          statusCode: 200,
          success: true,
          message: `${monitoringType} monitors retrieved successfully`,
          data: { items },
        });
      } catch (error) {
        return next(error);
      }
    },

    getHandler: async (req, res, next) => {
      try {
        const monitor = await getAdvancedMonitorById(req.user.id, monitoringType, req.params.id);
        return sendResponse(res, {
          statusCode: 200,
          success: true,
          message: `${monitoringType} monitor retrieved successfully`,
          data: monitor,
        });
      } catch (error) {
        return next(error);
      }
    },

    updateHandler: async (req, res, next) => {
      try {
        const monitor = await updateAdvancedMonitor(
          req.user.id,
          monitoringType,
          req.params.id,
          req.body
        );
        return sendResponse(res, {
          statusCode: 200,
          success: true,
          message: `${monitoringType} monitor updated successfully`,
          data: monitor,
        });
      } catch (error) {
        return next(error);
      }
    },

    deleteHandler: async (req, res, next) => {
      try {
        const result = await deleteAdvancedMonitor(req.user.id, monitoringType, req.params.id);
        return sendResponse(res, {
          statusCode: 200,
          success: true,
          message: `${monitoringType} monitor deleted successfully`,
          data: result,
        });
      } catch (error) {
        return next(error);
      }
    },

    checkNowHandler: async (req, res, next) => {
      try {
        const result = await triggerManualAdvancedCheck(req.user.id, monitoringType, req.params.id);
        return sendResponse(res, {
          statusCode: 200,
          success: true,
          message: `${monitoringType} check completed`,
          data: result,
        });
      } catch (error) {
        return next(error);
      }
    },

    historyHandler: async (req, res, next) => {
      try {
        const data = await listAdvancedMonitorHistory(
          req.user.id,
          monitoringType,
          req.params.id,
          req.validatedQuery
        );
        return sendResponse(res, {
          statusCode: 200,
          success: true,
          message: `${monitoringType} monitoring history retrieved successfully`,
          data,
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}
