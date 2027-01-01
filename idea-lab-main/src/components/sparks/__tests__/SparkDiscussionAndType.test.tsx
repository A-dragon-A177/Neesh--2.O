import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/test-utils';
import { SparkDiscussionSection, type SparkCommentItem } from '../SparkDiscussionSection';

describe('SparkDiscussionSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleComments: SparkCommentItem[] = [
    {
      id: 'c-1',
      sparkId: 'spk-1',
      parentId: null,
      authorId: 'user-owner',
      authorName: 'Aarav',
      authorUsername: 'aarav',
      authorAvatarUrl: null,
      authorGrade: 'SCOUT',
      body: 'Top level comment from Aarav',
      editedAt: null,
      createdAt: '2026-12-26T00:00:00.000Z',
      replies: [
        {
          id: 'c-2',
          sparkId: 'spk-1',
          parentId: 'c-1',
          authorId: 'user-other',
          authorName: 'Priya',
          authorUsername: 'priya',
          authorAvatarUrl: null,
          authorGrade: null,
          body: 'Nested level 1 reply from Priya',
          editedAt: null,
          createdAt: '2026-12-26T00:05:00.000Z',
          replies: [],
        },
      ],
    },
  ];

  it('shows Reply only on top-level comments and edit/delete only on own comments', () => {
    render(
      <SparkDiscussionSection
        sparkId="spk-1"
        currentUserId="user-owner"
        comments={sampleComments}
        onChanged={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText('Top level comment from Aarav')).toBeInTheDocument();
    expect(screen.getByText('Nested level 1 reply from Priya')).toBeInTheDocument();

    // Only 1 Reply button (on the top-level comment, never inside replies)
    expect(screen.getAllByRole('button', { name: /Reply/i })).toHaveLength(1);

    // Edit/delete only for own top-level comment, not Priya's reply
    expect(screen.getAllByRole('button', { name: /Edit comment/i })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Edit reply/i })).not.toBeInTheDocument();
  });

  it('prompts signed-out visitors cleanly with no composer or edit actions', () => {
    render(
      <SparkDiscussionSection
        sparkId="spk-1"
        currentUserId={null}
        comments={sampleComments}
        onChanged={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText(/Sign in to join the Spark discussion/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reply/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
  });
});
