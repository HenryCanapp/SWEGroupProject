import { assertSupabaseConfigured, supabase } from './supabase';
import { clearBackgroundedAt, expireBackgroundedSession } from './session-timeout';

export type TaskRecord = {
  id: number;
  title: string;
  completed: number;
  created_at: string;
};

export type EventHabitType = 'event' | 'habit';

export type EventHabitRecord = {
  id: number;
  user_id: string;
  title: string;
  type: EventHabitType;
  date: string;
  time: string;
  location: string;
  details: string;
  importance: number;
  recurrence: string;
  selected_days: string;
  day_times: string;
  created_at: string;
};

export type EventHabitInput = Omit<EventHabitRecord, 'id' | 'user_id' | 'created_at'>;

export type EventHabitPointsCompletion = {
  event_habit_id: number;
  occurrence_date: string;
  points_awarded: number;
};

export type CurrentUser = {
  id: string;
  username: string;
};

export type ProfileRecord = {
  user_id: string;
  username: string;
  display_name: string;
  about_me: string;
  avatar_uri: string;
};

export type ProfileInput = Pick<ProfileRecord, 'display_name' | 'about_me' | 'avatar_uri'>;

export type SearchableProfileRecord = Pick<
  ProfileRecord,
  'user_id' | 'username' | 'display_name' | 'avatar_uri'
> & {
  relationship_status: 'none' | 'pending_sent' | 'pending_received' | 'friends';
};

export type FriendNotification = {
  notification_id: number;
  notification_type: 'friend_request' | 'friend_request_accepted' | 'friend_request_declined';
  request_id: string;
  request_status: 'pending' | 'accepted' | 'declined' | 'removed';
  actor_id: string;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_uri: string;
  created_at: string;
};

export type FriendRecord = Pick<
  ProfileRecord,
  'user_id' | 'username' | 'display_name' | 'avatar_uri'
> & {
  points: number;
  is_self: boolean;
};

export type PointChallengeRecord = {
  id: string;
  challenger_id: string;
  challenger_username: string;
  challenger_display_name: string;
  challenger_avatar_uri: string;
  challenged_id: string;
  challenged_username: string;
  challenged_display_name: string;
  challenged_avatar_uri: string;
  target_points: number;
  duration_days: number;
  current_points: number;
  status: 'pending' | 'active' | 'declined' | 'completed';
  is_won: boolean | null;
  created_at: string;
  starts_at: string | null;
  ends_at: string | null;
};

export type CourseSearchRecord = {
  course_id: number;
  course_code: string;
  is_enrolled: boolean;
};

export type UserCourseRecord = {
  course_id: number;
  course_code: string;
  classmate_count: number;
  enrolled_at: string;
};

export type CourseClassmateRecord = Pick<
  ProfileRecord,
  'user_id' | 'username' | 'display_name' | 'avatar_uri'
> & {
  relationship_status: SearchableProfileRecord['relationship_status'];
};

function checkError(error: { message: string } | null) {
  if (error) {
    throw new Error(error.message);
  }
}

async function clearLocalAuthSession() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  checkError(error);
}

export async function initializeDatabase() {
  assertSupabaseConfigured();
  const { error } = await supabase.auth.getSession();
  checkError(error);
}

export async function createUser(username: string, email: string, password: string) {
  assertSupabaseConfigured();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { username: username.trim().toLowerCase() } },
  });
  checkError(error);
  await clearBackgroundedAt();
  return Boolean(data.session);
}

export async function loginUser(email: string, password: string) {
  assertSupabaseConfigured();
  const normalizedEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });
  if (error && [400, 401, 403, 404].includes(error.status ?? 0)) {
    await clearLocalAuthSession();
    return false;
  }
  checkError(error);

  if (!data.session || !data.user || data.user.email?.toLowerCase() !== normalizedEmail) {
    await clearLocalAuthSession();
    return false;
  }

  const { data: verifiedData, error: verificationError } = await supabase.auth.getUser(
    data.session.access_token
  );
  if (verificationError && [400, 401, 403, 404].includes(verificationError.status ?? 0)) {
    await clearLocalAuthSession();
    return false;
  }
  checkError(verificationError);
  if (verifiedData.user?.id !== data.user.id) {
    await clearLocalAuthSession();
    return false;
  }

  await clearBackgroundedAt();
  return true;
}

export async function logoutUser() {
  assertSupabaseConfigured();
  const { error } = await supabase.auth.signOut();
  checkError(error);
  await clearBackgroundedAt();
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  assertSupabaseConfigured();
  if (await expireBackgroundedSession()) {
    return null;
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  checkError(sessionError);
  if (!sessionData.session) {
    return null;
  }

  const { data, error } = await supabase.auth.getUser();
  if (error && [400, 401, 403, 404].includes(error.status ?? 0)) {
    await clearLocalAuthSession();
    return null;
  }
  checkError(error);
  if (!data.user) {
    await clearLocalAuthSession();
    return null;
  }

  return {
    id: data.user.id,
    username: data.user.user_metadata.username ?? data.user.email?.split('@')[0] ?? '',
  };
}

export async function isUserLoggedIn() {
  return Boolean(await getCurrentUser());
}

export async function addTask(title: string) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot add a task without a logged-in user.');
  }

  const { error } = await supabase.from('tasks').insert({ user_id: user.id, title });
  checkError(error);
}

export async function getTasks() {
  const { data, error } = await supabase.from('tasks').select('*').order('created_at', {
    ascending: false,
  });
  checkError(error);
  return data ?? [];
}

export async function deleteTask(id: number) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot delete a task without a logged-in user.');
  }

  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);
  checkError(error);
}

export async function getEventHabitPointsCompletions(
  startDate: string,
  endDate: string
): Promise<EventHabitPointsCompletion[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot load completions without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('get_event_habit_completions', {
    p_start_date: startDate,
    p_end_date: endDate,
  });
  checkError(error);
  return data ?? [];
}

export async function completeEventHabitOccurrence(
  eventHabitId: number,
  occurrenceDate: string,
  isOverdue = false
): Promise<number> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot complete an item without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('complete_event_habit_occurrence', {
    p_event_habit_id: eventHabitId,
    p_occurrence_date: occurrenceDate,
    p_is_overdue: isOverdue,
  });
  checkError(error);
  return data ?? 0;
}

export async function getTaskCount() {
  const { count, error } = await supabase.from('tasks').select('*', { count: 'exact', head: true });
  checkError(error);
  return count ?? 0;
}

export async function addEventHabit(input: EventHabitInput) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot add an event or habit without a logged-in user.');
  }

  const { error } = await supabase.from('events_habits').insert({ ...input, user_id: user.id });
  checkError(error);
}

export async function updateEventHabit(id: number, input: EventHabitInput) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot update an event or habit without a logged-in user.');
  }

  const { error } = await supabase
    .from('events_habits')
    .update(input)
    .eq('id', id)
    .eq('user_id', user.id);
  checkError(error);
}

export async function deleteEventHabit(id: number) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot delete an event or habit without a logged-in user.');
  }

  const { error } = await supabase
    .from('events_habits')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);
  checkError(error);
}

export async function getEventHabits(): Promise<EventHabitRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from('events_habits')
    .select(
      'id, user_id, title, type, date, time, location, details, importance, recurrence, selected_days, day_times, created_at'
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  checkError(error);
  return data ?? [];
}

export async function getProfile(): Promise<ProfileRecord | null> {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, username, display_name, about_me, avatar_uri')
    .eq('user_id', user.id)
    .maybeSingle();
  checkError(error);
  return (
    data ?? {
      user_id: user.id,
      username: user.username,
      display_name: '',
      about_me: '',
      avatar_uri: '',
    }
  );
}

export async function searchProfiles(searchTerm: string): Promise<SearchableProfileRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot search profiles without a logged-in user.');
  }

  const query = searchTerm.trim();
  if (query.length < 2) {
    return [];
  }

  const { data, error } = await supabase.rpc('search_profiles', { search_term: query });
  checkError(error);
  return data ?? [];
}

export async function getFriends(): Promise<FriendRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot load friends without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('get_weekly_friends');
  checkError(error);
  return data ?? [];
}

export async function getPointChallenges(): Promise<PointChallengeRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot load challenges without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('get_point_challenges');
  checkError(error);
  return data ?? [];
}

export async function createPointChallenge(
  challengedUserId: string,
  targetPoints: number,
  durationDays: number
) {
  const { data, error } = await supabase.rpc('create_point_challenge', {
    challenged_user_id: challengedUserId,
    target_points: targetPoints,
    duration_days: durationDays,
  });
  checkError(error);
  return data;
}

export async function respondToPointChallenge(challengeId: string, accept: boolean) {
  const { error } = await supabase.rpc('respond_to_point_challenge', {
    challenge_id: challengeId,
    accept_challenge: accept,
  });
  checkError(error);
}

export async function sendFriendRequest(userId: string) {
  const { error } = await supabase.rpc('send_friend_request', { target_user_id: userId });
  checkError(error);
}

export async function respondToFriendRequest(requestId: string, accept: boolean) {
  const { error } = await supabase.rpc('respond_to_friend_request', {
    request_id: requestId,
    accept_request: accept,
  });
  checkError(error);
}

export async function removeFriend(userId: string) {
  const { error } = await supabase.rpc('remove_friend', { friend_user_id: userId });
  checkError(error);
}

export async function getFriendNotifications(): Promise<FriendNotification[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot load notifications without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('get_friend_notifications');
  checkError(error);
  return data ?? [];
}

export async function saveProfile(input: ProfileInput) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot save a profile without a logged-in user.');
  }

  const { error } = await supabase.from('profiles').upsert(
    {
      user_id: user.id,
      username: user.username,
      ...input,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  checkError(error);
}

export async function searchCourses(searchTerm: string): Promise<CourseSearchRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot search courses without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('search_courses', { search_term: searchTerm });
  checkError(error);
  return data ?? [];
}

export async function getMyCourses(): Promise<UserCourseRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot load courses without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('get_my_courses');
  checkError(error);
  return data ?? [];
}

export async function joinOrCreateCourse(courseCode: string): Promise<number> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot join a course without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('join_or_create_course', {
    course_code: courseCode,
  });
  checkError(error);
  return data;
}

export async function getCourseClassmates(courseId: number): Promise<CourseClassmateRecord[]> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot load classmates without a logged-in user.');
  }

  const { data, error } = await supabase.rpc('get_course_classmates', {
    course_id: courseId,
  });
  checkError(error);
  return data ?? [];
}

export type EventHabitCompletion = {
  event_habit_id: number;
  occurrence_date: string;
};

export async function getEventHabitCompletions(): Promise<EventHabitCompletion[]> {
  const user = await getCurrentUser();
  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from('event_habit_completions')
    .select('event_habit_id, occurrence_date')
    .eq('user_id', user.id);
  checkError(error);
  return data ?? [];
}

export async function markEventHabitCompleteMany(
  eventHabitId: number,
  occurrenceDates: string[],
  overdueDates: string[] = []
): Promise<number> {
  if (!occurrenceDates.length) {
    return 0;
  }

  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot complete an event or habit without a logged-in user.');
  }

  let pointsAwarded = 0;
  const overdueDateSet = new Set(overdueDates);
  for (const occurrenceDate of occurrenceDates) {
    pointsAwarded += await completeEventHabitOccurrence(
      eventHabitId,
      occurrenceDate,
      overdueDateSet.has(occurrenceDate)
    );
  }

  const { error } = await supabase.from('event_habit_completions').upsert(
    occurrenceDates.map((occurrenceDate) => ({
      user_id: user.id,
      event_habit_id: eventHabitId,
      occurrence_date: occurrenceDate,
    })),
    { onConflict: 'event_habit_id,occurrence_date', ignoreDuplicates: true }
  );
  checkError(error);
  return pointsAwarded;
}

export async function undoEventHabitCompletions(
  eventHabitId: number,
  occurrenceDates: string[]
) {
  if (!occurrenceDates.length) {
    return;
  }

  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Cannot remove a completed item without a logged-in user.');
  }

  const { error } = await supabase.rpc('undo_event_habit_occurrences', {
    p_event_habit_id: eventHabitId,
    p_occurrence_dates: occurrenceDates,
  });
  checkError(error);
}

export async function markEventHabitComplete(
  eventHabitId: number,
  occurrenceDate: string,
  isOverdue = false
) {
  await markEventHabitCompleteMany(
    eventHabitId,
    [occurrenceDate],
    isOverdue ? [occurrenceDate] : []
  );
}
