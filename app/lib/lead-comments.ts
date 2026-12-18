export const commentAudiences = ['internal', 'worker', 'buyer', 'shared'] as const;
export type CommentAudience = typeof commentAudiences[number];
export type SharedComment = { body: string; createdAt: string };
