import express from "express";
import {
  authenticateUser,
  authorizeAdmin,
  authorizeModeratorOrAdmin,
} from "../../../middleware/authentication.js";
import {
  roleValidation,
  accountStateValidation,
  moderationValidation,
  positiveIdValidation,
  adminListValidation,
} from "../validations/admin.validation.js";
import {
  getAdminOverviewController,
  listAdminUsersController,
  updateAdminUserRoleController,
  updateAdminUserAccountStateController,
  listAdminQuestionsController,
  listAdminAnswersController,
  moderateQuestionController,
  moderateAnswerController,
  listAdminAuditLogsController,
  listAdminReportsController,
  resolveAdminReportController,
  deleteAdminQuestionController,
  deleteAdminAnswerController,
} from "../controller/admin.controller.js";

const router = express.Router();
router.use(authenticateUser);

router.get("/overview", authorizeAdmin, getAdminOverviewController);
router.get(
  "/users",
  authorizeAdmin,
  adminListValidation,
  listAdminUsersController,
);
router.patch(
  "/users/:userId/role",
  roleValidation,
  authorizeAdmin,
  updateAdminUserRoleController,
);
router.patch(
  "/users/:userId/account-state",
  accountStateValidation,
  authorizeAdmin,
  updateAdminUserAccountStateController,
);

router.get(
  "/questions",
  authorizeModeratorOrAdmin,
  adminListValidation,
  listAdminQuestionsController,
);
router.patch(
  "/questions/:questionId/moderation",
  positiveIdValidation,
  moderationValidation,
  authorizeModeratorOrAdmin,
  moderateQuestionController,
);
router.get(
  "/answers",
  authorizeModeratorOrAdmin,
  adminListValidation,
  listAdminAnswersController,
);
router.patch(
  "/answers/:answerId/moderation",
  positiveIdValidation,
  moderationValidation,
  authorizeModeratorOrAdmin,
  moderateAnswerController,
);
router.get(
  "/audit-logs",
  authorizeModeratorOrAdmin,
  adminListValidation,
  listAdminAuditLogsController,
);
router.get(
  "/reports",
  authorizeModeratorOrAdmin,
  adminListValidation,
  listAdminReportsController,
);
router.patch(
  "/reports/:reportId/review",
  positiveIdValidation,
  authorizeModeratorOrAdmin,
  resolveAdminReportController,
);
router.delete(
  "/questions/:questionId",
  positiveIdValidation,
  authorizeModeratorOrAdmin,
  deleteAdminQuestionController,
);
router.delete(
  "/answers/:answerId",
  positiveIdValidation,
  authorizeModeratorOrAdmin,
  deleteAdminAnswerController,
);

export default router;
