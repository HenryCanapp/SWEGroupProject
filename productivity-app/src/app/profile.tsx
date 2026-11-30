import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import { BottomRibbon } from '@/components/bottom-ribbon';
import { ProfileAvatar } from '@/components/profile-avatar';
import { ScreenSwipe } from '@/components/screen-swipe';
import {
  getCourseClassmates,
  getMyCourses,
  getProfile,
  joinOrCreateCourse,
  isUserLoggedIn,
  logoutUser,
  searchCourses,
  sendFriendRequest,
  type CourseClassmateRecord,
  type CourseSearchRecord,
  type ProfileRecord,
  type UserCourseRecord,
} from '@/lib/database';

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [courses, setCourses] = useState<UserCourseRecord[]>([]);
  const [courseCode, setCourseCode] = useState('');
  const [courseMatches, setCourseMatches] = useState<CourseSearchRecord[]>([]);
  const [classmates, setClassmates] = useState<CourseClassmateRecord[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<UserCourseRecord | null>(null);
  const [isSearchingCourses, setIsSearchingCourses] = useState(false);
  const [isUpdatingCourse, setIsUpdatingCourse] = useState(false);
  const [isLoadingClassmates, setIsLoadingClassmates] = useState(false);
  const [sendingRequestTo, setSendingRequestTo] = useState('');
  const [courseError, setCourseError] = useState('');

  useEffect(() => {
    isUserLoggedIn().then((loggedIn) => {
      if (!loggedIn) {
        router.replace('/');
      }
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      Promise.all([getProfile(), getMyCourses()])
        .then(([nextProfile, nextCourses]) => {
          if (isActive) {
            setProfile(nextProfile);
            setCourses(nextCourses);
          }
        })
        .catch((error) => {
          console.error('Failed to load profile and courses:', error);
        });

      return () => {
        isActive = false;
      };
    }, [])
  );

  useEffect(() => {
    let isActive = true;
    const searchTerm = courseCode.trim();

    if (searchTerm.length < 2) {
      return () => {
        isActive = false;
      };
    }

    const timeout = setTimeout(() => {
      setIsSearchingCourses(true);
      searchCourses(searchTerm)
        .then((matches) => {
          if (isActive) {
            setCourseMatches(matches);
          }
        })
        .catch((error) => {
          console.error('Failed to search courses:', error);
          if (isActive) {
            setCourseError('Unable to search courses. Please try again.');
          }
        })
        .finally(() => {
          if (isActive) {
            setIsSearchingCourses(false);
          }
        });
    }, 250);

    return () => {
      isActive = false;
      clearTimeout(timeout);
    };
  }, [courseCode]);

  const handleLogout = async () => {
    await logoutUser();
    router.replace('/');
  };

  const refreshCourses = async () => {
    const nextCourses = await getMyCourses();
    setCourses(nextCourses);
    return nextCourses;
  };

  const openCourse = async (course: UserCourseRecord) => {
    setSelectedCourse(course);
    setIsLoadingClassmates(true);
    setCourseError('');
    try {
      setClassmates(await getCourseClassmates(course.course_id));
    } catch (error) {
      console.error('Failed to load classmates:', error);
      setCourseError('Unable to load classmates. Please try again.');
      setClassmates([]);
    } finally {
      setIsLoadingClassmates(false);
    }
  };

  const handleCourseSelection = async (match?: CourseSearchRecord) => {
    const requestedCode = match?.course_code ?? courseCode.trim();
    if (requestedCode.length < 2) {
      setCourseError('Enter a course code with at least 2 characters.');
      return;
    }

    setIsUpdatingCourse(true);
    setCourseError('');
    try {
      const courseId = match?.is_enrolled
        ? match.course_id
        : await joinOrCreateCourse(requestedCode);
      const nextCourses = await refreshCourses();
      const selected = nextCourses.find((course) => course.course_id === courseId);
      if (selected) {
        await openCourse(selected);
      }
      setCourseCode('');
      setCourseMatches([]);
    } catch (error) {
      console.error('Failed to join or create course:', error);
      setCourseError('Unable to add this course. Please try again.');
    } finally {
      setIsUpdatingCourse(false);
    }
  };

  const handleSendFriendRequest = async (classmate: CourseClassmateRecord) => {
    if (classmate.relationship_status !== 'none') {
      return;
    }

    setSendingRequestTo(classmate.user_id);
    setCourseError('');
    try {
      await sendFriendRequest(classmate.user_id);
      setClassmates((current) =>
        current.map((member) =>
          member.user_id === classmate.user_id
            ? { ...member, relationship_status: 'pending_sent' }
            : member
        )
      );
    } catch (error) {
      console.error('Unable to send classmate friend request:', error);
      setCourseError('Unable to send the friend request. Please try again.');
    } finally {
      setSendingRequestTo('');
    }
  };

  const username = profile?.username ?? '';
  const displayName = profile?.display_name || username;
  const aboutMe = profile?.about_me ?? '';

  return (
    <ScreenSwipe>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScrollView contentContainerStyle={styles.content}>
            <ProfileAvatar uri={profile?.avatar_uri ?? ''} name={displayName} size={112} />

            <Text style={styles.displayName}>{displayName}</Text>
            {username ? <Text style={styles.username}>@{username}</Text> : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>About Me</Text>
              {aboutMe ? (
                <Text style={styles.aboutText}>{aboutMe}</Text>
              ) : (
                <Text style={styles.placeholderText}>
                  Tell others about yourself. Tap Edit Profile to add an About Me section.
                </Text>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Classes</Text>
              <Text style={styles.sectionDescription}>
                Find a course or add a new course code.
              </Text>
              <TextInput
                accessibilityLabel="Search course code"
                value={courseCode}
                onChangeText={(value) => {
                  setCourseCode(value);
                  setCourseMatches([]);
                  setIsSearchingCourses(false);
                  setCourseError('');
                }}
                placeholder="Course code, e.g. BIO 101"
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="search"
                style={styles.courseInput}
              />

              {courseCode.trim().length >= 2 ? (
                <View style={styles.courseOptions}>
                  {courseMatches.map((match) => (
                    <Pressable
                      key={match.course_id}
                      accessibilityRole="button"
                      disabled={isUpdatingCourse}
                      onPress={() => void handleCourseSelection(match)}
                      style={styles.courseOption}
                    >
                      <Text style={styles.courseOptionCode}>{match.course_code}</Text>
                      <Text style={styles.courseOptionAction}>
                        {match.is_enrolled ? 'Open class' : 'Join class'}
                      </Text>
                    </Pressable>
                  ))}
                  {!courseMatches.some(
                    (match) => match.course_code.toLowerCase() === courseCode.trim().toLowerCase()
                  ) ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={isUpdatingCourse}
                      onPress={() => void handleCourseSelection()}
                      style={styles.courseOption}
                    >
                      <Text style={styles.courseOptionCode}>
                        Create “{courseCode.trim().toUpperCase()}”
                      </Text>
                      <Text style={styles.courseOptionAction}>
                        {isUpdatingCourse ? 'Adding...' : 'Create class'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {isSearchingCourses ? (
                    <Text style={styles.courseHint}>Searching courses...</Text>
                  ) : null}
                </View>
              ) : null}

              {courseError ? <Text style={styles.courseError}>{courseError}</Text> : null}

              <Text style={styles.subsectionTitle}>Your classes</Text>
              {courses.length ? (
                <View style={styles.courseList}>
                  {courses.map((course) => (
                    <Pressable
                      key={course.course_id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedCourse?.course_id === course.course_id }}
                      onPress={() => void openCourse(course)}
                      style={[
                        styles.courseRow,
                        selectedCourse?.course_id === course.course_id && styles.selectedCourseRow,
                      ]}
                    >
                      <View style={styles.courseRowCopy}>
                        <Text style={styles.courseRowCode}>{course.course_code}</Text>
                        <Text style={styles.courseRowCount}>
                          {course.classmate_count} {course.classmate_count === 1 ? 'classmate' : 'classmates'}
                        </Text>
                      </View>
                      <Text style={styles.courseChevron}>›</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text style={styles.placeholderText}>Your added classes will appear here.</Text>
              )}

              {selectedCourse ? (
                <View style={styles.classmatesSection}>
                  <View style={styles.classmatesHeader}>
                    <Text style={styles.subsectionTitle}>{selectedCourse.course_code}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Close class roster"
                      onPress={() => {
                        setSelectedCourse(null);
                        setClassmates([]);
                      }}
                      style={styles.closeRosterButton}
                    >
                      <Text style={styles.closeRosterText}>×</Text>
                    </Pressable>
                  </View>
                  {isLoadingClassmates ? (
                    <Text style={styles.placeholderText}>Loading classmates...</Text>
                  ) : classmates.length ? (
                    <View style={styles.classmateList}>
                      {classmates.map((classmate) => {
                        const actionText =
                          classmate.relationship_status === 'friends'
                            ? 'Friends'
                            : classmate.relationship_status === 'pending_sent'
                              ? 'Request sent'
                              : classmate.relationship_status === 'pending_received'
                                ? 'Request received'
                                : sendingRequestTo === classmate.user_id
                                  ? 'Sending...'
                                  : 'Add friend';
                        const canSendRequest =
                          classmate.relationship_status === 'none' &&
                          sendingRequestTo !== classmate.user_id;

                        return (
                          <View key={classmate.user_id} style={styles.classmateRow}>
                            <ProfileAvatar
                              uri={classmate.avatar_uri}
                              name={classmate.display_name || classmate.username}
                              size={40}
                            />
                            <View style={styles.classmateCopy}>
                              <Text style={styles.classmateName} numberOfLines={1}>
                                {classmate.display_name || classmate.username}
                              </Text>
                              <Text style={styles.classmateUsername} numberOfLines={1}>
                                @{classmate.username}
                              </Text>
                            </View>
                            <Pressable
                              accessibilityRole="button"
                              disabled={!canSendRequest}
                              onPress={() => void handleSendFriendRequest(classmate)}
                              style={[
                                styles.friendRequestButton,
                                !canSendRequest && styles.friendRequestButtonDisabled,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.friendRequestText,
                                  !canSendRequest && styles.friendRequestTextDisabled,
                                ]}
                              >
                                {actionText}
                              </Text>
                            </Pressable>
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <Text style={styles.placeholderText}>
                      No other students have added this class yet.
                    </Text>
                  )}
                </View>
              ) : null}
            </View>

            <Pressable onPress={() => router.push('/edit-profile')} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Edit Profile</Text>
            </Pressable>

            <Pressable onPress={handleLogout} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Logout</Text>
            </Pressable>
          </ScrollView>

          <BottomRibbon />
        </View>
      </SafeAreaView>
    </ScreenSwipe>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  container: {
    flex: 1,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 120,
  },
  displayName: {
    fontSize: 28,
    fontWeight: '600',
    marginTop: 16,
    color: '#111827',
    textAlign: 'center',
  },
  username: {
    fontSize: 15,
    color: '#6b7280',
    marginTop: 4,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    marginTop: 24,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
    color: '#111827',
  },
  aboutText: {
    fontSize: 16,
    lineHeight: 22,
    color: '#374151',
  },
  placeholderText: {
    fontSize: 15,
    lineHeight: 21,
    color: '#9ca3af',
    fontStyle: 'italic',
  },
  sectionDescription: {
    color: '#6b7280',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  courseInput: {
    color: '#111827',
    fontSize: 15,
    backgroundColor: '#f9fafb',
    borderColor: '#d1d5db',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  courseOptions: {
    marginTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    borderRadius: 9,
    overflow: 'hidden',
  },
  courseOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  courseOptionCode: {
    flex: 1,
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
  },
  courseOptionAction: {
    color: '#2563eb',
    fontSize: 13,
    fontWeight: '600',
  },
  courseHint: {
    color: '#6b7280',
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  courseError: {
    color: '#b91c1c',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
  },
  subsectionTitle: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 18,
    marginBottom: 5,
  },
  courseList: {
    marginTop: 4,
  },
  courseRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e7eb',
    paddingHorizontal: 4,
    gap: 12,
  },
  selectedCourseRow: {
    backgroundColor: '#f0fdf4',
  },
  courseRowCopy: {
    flex: 1,
    minWidth: 0,
  },
  courseRowCode: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '600',
  },
  courseRowCount: {
    color: '#6b7280',
    fontSize: 13,
    marginTop: 3,
  },
  courseChevron: {
    color: '#6b7280',
    fontSize: 24,
    lineHeight: 26,
  },
  classmatesSection: {
    marginTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#d1d5db',
    paddingTop: 8,
  },
  classmatesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeRosterButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: '#f3f4f6',
  },
  closeRosterText: {
    color: '#4b5563',
    fontSize: 22,
    lineHeight: 24,
  },
  classmateList: {
    marginTop: 4,
  },
  classmateRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e7eb',
  },
  classmateCopy: {
    flex: 1,
    minWidth: 0,
  },
  classmateName: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
  },
  classmateUsername: {
    color: '#6b7280',
    fontSize: 12,
    marginTop: 2,
  },
  friendRequestButton: {
    width: 96,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#2563eb',
    paddingHorizontal: 5,
  },
  friendRequestButtonDisabled: {
    backgroundColor: '#f3f4f6',
  },
  friendRequestText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  friendRequestTextDisabled: {
    color: '#6b7280',
  },
  primaryButton: {
    width: '100%',
    maxWidth: 480,
    marginTop: 24,
    backgroundColor: '#111827',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    width: '100%',
    maxWidth: 480,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '600',
  },
});
