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
  reportReviewValidation,
  reportReleaseValidation,
  reportListValidation,
  adminUserListValidation,
  permanentDeleteValidation,
  auditLogListValidation,
  userDetailValidation,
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
  getAdminUserDetailController,
  releaseAdminReportClaimController,
} from "../controller/admin.controller.js";

const router = express.Router();
router.use(authenticateUser);

router.get("/overview", authorizeModeratorOrAdmin, getAdminOverviewController);
router.get(
  "/users",
  authorizeAdmin,
  adminUserListValidation,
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
  "/users/:userId",
  authorizeAdmin,
  positiveIdValidation,
  userDetailValidation,
  getAdminUserDetailController,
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
  auditLogListValidation,
  listAdminAuditLogsController,
);
router.get(
  "/reports",
  authorizeModeratorOrAdmin,
  reportListValidation,
  listAdminReportsController,
);
router.patch(
  "/reports/:reportId/review",
  authorizeModeratorOrAdmin,
  reportReviewValidation,
  resolveAdminReportController,
);
// Gives up a claim (status under_review back to pending). The service allows
// the claiming reviewer, or an active administrator as an override.
router.patch(
  "/reports/:reportId/release",
  authorizeModeratorOrAdmin,
  reportReleaseValidation,
  releaseAdminReportClaimController,
);
router.delete(
  "/questions/:questionId",
  positiveIdValidation,
  permanentDeleteValidation,
  authorizeAdmin,
  deleteAdminQuestionController,
);
router.delete(
  "/answers/:answerId",
  positiveIdValidation,
  permanentDeleteValidation,
  authorizeAdmin,
  deleteAdminAnswerController,
);

export default router;
