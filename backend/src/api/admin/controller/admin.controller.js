import { StatusCodes } from "http-status-codes";
import {
  getAdminOverviewService,
  listAdminUsersService,
  updateAdminUserRoleService,
  updateAdminUserAccountStateService,
  listAdminQuestionsService,
  listAdminAnswersService,
  moderateQuestionService,
  moderateAnswerService,
  listAdminAuditLogsService,
  listAdminReportsService,
  resolveAdminReportService,
  deleteAdminQuestionService,
  deleteAdminAnswerService,
} from "../service/admin.service.js";

const listOptions = (req) => ({
  page: req.query.page,
  limit: req.query.limit,
  search: req.query.search,
});

export const getAdminOverviewController = async (req, res, next) => {
  try {
    const data = await getAdminOverviewService();
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminUsersController = async (req, res, next) => {
  try {
    const { data, meta } = await listAdminUsersService(listOptions(req));
    res.status(StatusCodes.OK).json({ success: true, data, meta });
  } catch (error) {
    next(error);
  }
};

export const updateAdminUserRoleController = async (req, res, next) => {
  try {
    const data = await updateAdminUserRoleService({
      userId: req.params.userId,
      role: req.body.role,
      actingAdminId: req.user.id,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateAdminUserAccountStateController = async (req, res, next) => {
  try {
    const data = await updateAdminUserAccountStateService({
      userId: req.params.userId,
      state: req.body.state,
      suspensionDays: req.body.suspensionDays,
      reason: req.body.reason,
      actingAdminId: req.user.id,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminQuestionsController = async (req, res, next) => {
  try {
    const { data, meta } = await listAdminQuestionsService(listOptions(req));
    res.status(StatusCodes.OK).json({ success: true, data, meta });
  } catch (error) {
    next(error);
  }
};

export const listAdminAnswersController = async (req, res, next) => {
  try {
    const { data, meta } = await listAdminAnswersService(listOptions(req));
    res.status(StatusCodes.OK).json({ success: true, data, meta });
  } catch (error) {
    next(error);
  }
};

export const moderateQuestionController = async (req, res, next) => {
  try {
    const data = await moderateQuestionService({
      questionId: req.params.questionId,
      action: req.body.action,
      actorId: req.user.id,
      note: req.body.note,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const moderateAnswerController = async (req, res, next) => {
  try {
    const data = await moderateAnswerService({
      answerId: req.params.answerId,
      action: req.body.action,
      actorId: req.user.id,
      note: req.body.note,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminAuditLogsController = async (req, res, next) => {
  try {
    const { data, meta } = await listAdminAuditLogsService(listOptions(req));
    res.status(StatusCodes.OK).json({ success: true, data, meta });
  } catch (error) {
    next(error);
  }
};

export const listAdminReportsController = async (req, res, next) => {
  try {
    const { data, meta } = await listAdminReportsService({
      ...listOptions(req),
      status: req.query.status,
      targetType: req.query.targetType,
    });
    res.status(StatusCodes.OK).json({ success: true, data, meta });
  } catch (error) {
    next(error);
  }
};

export const resolveAdminReportController = async (req, res, next) => {
  try {
    const data = await resolveAdminReportService({
      reportId: req.params.reportId,
      status: req.body.status,
      action: req.body.action,
      note: req.body.note,
      suspensionDays: req.body.suspensionDays,
      actorId: req.user.id,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const deleteAdminQuestionController = async (req, res, next) => {
  try {
    const data = await deleteAdminQuestionService(req.params.questionId);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const deleteAdminAnswerController = async (req, res, next) => {
  try {
    const data = await deleteAdminAnswerService(req.params.answerId);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
