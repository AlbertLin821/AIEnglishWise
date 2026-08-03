"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.attachSessionReviewFlags = attachSessionReviewFlags;
exports.mapSessionsWithReviewFlags = mapSessionsWithReviewFlags;
function attachSessionReviewFlags(session) {
    const hasAiQueued = (session.answers ?? []).some((a) => a.aiModel === 'ai_queued');
    const hasAiGrading = (session.answers ?? []).some((a) => a.aiModel === 'ai_grading');
    const hasPendingReview = (session.answers ?? []).some((a) => a.aiModel === 'pending_review');
    return { ...session, hasPendingReview, hasAiGrading, hasAiQueued };
}
function mapSessionsWithReviewFlags(sessions) {
    return sessions.map(attachSessionReviewFlags);
}
//# sourceMappingURL=sessionReviewFlags.js.map