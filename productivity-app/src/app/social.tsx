import { useCallback, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import { BottomRibbon } from '@/components/bottom-ribbon';
import { ProfileAvatar } from '@/components/profile-avatar';
import { ScreenSwipe } from '@/components/screen-swipe';
import {
  getFriends,
  getCurrentUser,
  getPointChallenges,
  createPointChallenge,
  removeFriend,
  respondToPointChallenge,
  sendFriendRequest,
  searchProfiles,
  type FriendRecord,
  type PointChallengeRecord,
  type SearchableProfileRecord,
} from '@/lib/database';

const FRIENDS_LIMIT = 10;

export default function SocialPage() {
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [challenges, setChallenges] = useState<PointChallengeRecord[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [challengeError, setChallengeError] = useState('');
  const [isAddFriendVisible, setIsAddFriendVisible] = useState(false);
  const [challengeFriend, setChallengeFriend] = useState<FriendRecord | null>(null);
  const [challengePoints, setChallengePoints] = useState('100');
  const [challengeDays, setChallengeDays] = useState('7');
  const [challengeFormError, setChallengeFormError] = useState('');
  const [isSendingChallenge, setIsSendingChallenge] = useState(false);
  const [respondingToChallenge, setRespondingToChallenge] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<SearchableProfileRecord[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [isAddingFriend, setIsAddingFriend] = useState('');
  const [showAllFriends, setShowAllFriends] = useState(false);
  const [openFriendMenuId, setOpenFriendMenuId] = useState('');

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      const loadFriends = async () => {
        setFriends([]);
        setLoadError('');
        setIsLoading(true);
        try {
          const user = await getCurrentUser();
          if (!user) {
            router.replace('/');
            return;
          }

          const profiles = await getFriends();

          if (isActive) {
            setCurrentUserId(user.id);
            setFriends(profiles);
            setLoadError('');
          }
          try {
            const userChallenges = await getPointChallenges();
            if (isActive) {
              setChallenges(userChallenges);
              setChallengeError('');
            }
          } catch (error) {
            console.error('Unable to load point challenges:', error);
            if (isActive) {
              setChallengeError('Unable to load challenges. Please try again.');
            }
          }
        } catch (error) {
          console.error('Unable to load social friends:', error);
          if (isActive) {
            setLoadError('Unable to load your friends. Please try again.');
          }
        } finally {
          if (isActive) {
            setIsLoading(false);
          }
        }
      };

      void loadFriends();
      return () => {
        isActive = false;
      };
    }, [])
  );

  const sortedFriends = useMemo(
    () =>
      [...friends].sort(
        (first, second) =>
          second.points - first.points ||
          first.username.localeCompare(second.username)
      ),
    [friends]
  );
  const friendCount = friends.filter((friend) => !friend.is_self).length;
  const visibleFriends = showAllFriends
    ? sortedFriends
    : sortedFriends.slice(0, FRIENDS_LIMIT);
  const incomingChallenges = challenges.filter(
    (challenge) => challenge.status === 'pending' && challenge.challenged_id === currentUserId
  );
  const activeChallenges = challenges.filter((challenge) => challenge.status === 'active');
  const pastChallenges = challenges.filter(
    (challenge) => challenge.status === 'completed' || challenge.status === 'declined'
  );

  const openAddFriend = () => {
    setSearchTerm('');
    setSearchResults([]);
    setSearchError('');
    setIsAddFriendVisible(true);
  };

  const handleSearch = async () => {
    const query = searchTerm.trim();
    if (query.length < 2) {
      setSearchResults([]);
      setSearchError('Enter at least 2 characters to search.');
      return;
    }

    setIsSearching(true);
    setSearchError('');
    setSearchResults([]);
    try {
      setSearchResults(await searchProfiles(query));
    } catch (error) {
      console.error('Unable to search for friends:', error);
      setSearchError('Unable to search right now. Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleAddFriend = async (profile: SearchableProfileRecord) => {
    if (profile.relationship_status !== 'none') {
      return;
    }

    setIsAddingFriend(profile.user_id);
    setSearchError('');
    try {
      await sendFriendRequest(profile.user_id);
      setSearchResults((results) =>
        results.map((result) =>
          result.user_id === profile.user_id
            ? { ...result, relationship_status: 'pending_sent' }
            : result
        )
      );
    } catch (error) {
      console.error('Unable to send friend request:', error);
      setSearchError('Unable to send the friend request. Please try again.');
    } finally {
      setIsAddingFriend('');
    }
  };

  const handleUnfriend = async (friend: FriendRecord) => {
    setLoadError('');
    try {
      await removeFriend(friend.user_id);
      setFriends((currentFriends) =>
        currentFriends.filter((currentFriend) => currentFriend.user_id !== friend.user_id)
      );
      setOpenFriendMenuId('');
    } catch (error) {
      console.error('Unable to unfriend user:', error);
      setLoadError('Unable to remove this friend. Please try again.');
    }
  };

  const openChallenge = (friend: FriendRecord) => {
    setChallengeFriend(friend);
    setChallengePoints('100');
    setChallengeDays('7');
    setChallengeFormError('');
  };

  const handleCreateChallenge = async () => {
    const points = Number(challengePoints);
    const days = Number(challengeDays);
    if (!Number.isInteger(points) || points < 1 || points > 1000000) {
      setChallengeFormError('Enter a point goal from 1 to 1,000,000.');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setChallengeFormError('Enter a timeframe from 1 to 365 days.');
      return;
    }
    if (!challengeFriend) {
      return;
    }

    setIsSendingChallenge(true);
    setChallengeFormError('');
    try {
      await createPointChallenge(challengeFriend.user_id, points, days);
      setChallengeFriend(null);
      setChallenges(await getPointChallenges());
      setChallengeError('');
    } catch (error) {
      console.error('Unable to send point challenge:', error);
      setChallengeFormError('Unable to send the challenge. Please try again.');
    } finally {
      setIsSendingChallenge(false);
    }
  };

  const handleChallengeResponse = async (challenge: PointChallengeRecord, accept: boolean) => {
    setRespondingToChallenge(challenge.id);
    setChallengeError('');
    try {
      await respondToPointChallenge(challenge.id, accept);
      setChallenges(await getPointChallenges());
    } catch (error) {
      console.error('Unable to respond to point challenge:', error);
      setChallengeError('Unable to update this challenge. Please try again.');
    } finally {
      setRespondingToChallenge('');
    }
  };

  return (
    <ScreenSwipe>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Friends</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add a friend"
                onPress={openAddFriend}
                style={({ pressed }) => [styles.addFriendIconButton, pressed && styles.pressed]}
              >
                <View style={styles.addFriendIconHorizontal} />
                <View style={styles.addFriendIconVertical} />
              </Pressable>
            </View>

            <View style={styles.leaderboardCard}>
              <View style={styles.leaderboardHeader}>
                <View>
                  <Text style={styles.sectionTitle}>Leaderboard</Text>
                  <Text style={styles.friendCount}>
                    {friendCount} {friendCount === 1 ? 'friend' : 'friends'}
                  </Text>
                </View>
              </View>

              {loadError ? (
                <Text style={styles.errorText}>{loadError}</Text>
              ) : isLoading ? (
                <Text style={styles.emptyText}>Loading friends...</Text>
              ) : friends.length === 0 ? (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyTitle}>Your leaderboard starts here</Text>
                  <Text style={styles.emptyText}>
                    Add a friend to see their points here. Complete scheduled items to earn points.
                  </Text>
                </View>
              ) : (
                <>
                  {visibleFriends.map((friend, index) => {
                    const hasChallenge = challenges.some(
                      (challenge) =>
                        ((challenge.challenger_id === currentUserId &&
                          challenge.challenged_id === friend.user_id) ||
                          (challenge.challenger_id === friend.user_id &&
                            challenge.challenged_id === currentUserId)) &&
                        (challenge.status === 'pending' || challenge.status === 'active')
                    );
                    return (
                      <View key={friend.user_id}>
                        <View
                          style={[
                            styles.friendRow,
                            friend.is_self && styles.currentUserRow,
                          ]}
                        >
                          <Text style={styles.rank}>{index + 1}</Text>
                          <ProfileAvatar
                            uri={friend.avatar_uri}
                            name={friend.display_name || friend.username}
                            size={40}
                          />
                          <View style={styles.friendInfo}>
                            <View style={styles.nameLine}>
                              <Text
                                style={[
                                  styles.displayName,
                                  friend.is_self && styles.currentUserName,
                                ]}
                                numberOfLines={1}
                              >
                                {friend.display_name || friend.username}
                                {friend.is_self ? ' (You)' : ''}
                              </Text>
                              {!friend.is_self ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`More options for ${friend.display_name || friend.username}`}
                                  accessibilityState={{ expanded: openFriendMenuId === friend.user_id }}
                                  onPress={() =>
                                    setOpenFriendMenuId((openId) =>
                                      openId === friend.user_id ? '' : friend.user_id
                                    )
                                  }
                                  style={styles.moreButton}
                                >
                                  <Text style={styles.moreButtonText}>•••</Text>
                                </Pressable>
                              ) : null}
                            </View>
                            <Text style={styles.username} numberOfLines={1}>
                              @{friend.username}
                            </Text>
                          </View>
                          {!friend.is_self ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={hasChallenge ? 'Challenged' : `Challenge ${friend.username}`}
                              disabled={hasChallenge}
                              onPress={() => openChallenge(friend)}
                              style={[
                                styles.challengeButton,
                                hasChallenge && styles.challengedButton,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.challengeButtonText,
                                  hasChallenge && styles.challengedButtonText,
                                ]}
                                numberOfLines={1}
                              >
                                {hasChallenge ? 'Challenged' : 'Challenge'}
                              </Text>
                            </Pressable>
                          ) : null}
                          <View style={styles.pointsBlock}>
                            <Text style={styles.points}>
                              {friend.points.toLocaleString()}
                            </Text>
                            <Text style={styles.pointsLabel}>points</Text>
                          </View>
                        </View>
                        {openFriendMenuId === friend.user_id ? (
                          <View style={styles.friendMenu}>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => void handleUnfriend(friend)}
                              style={styles.unfriendButton}
                            >
                              <Text style={styles.unfriendText}>Unfriend</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    );
                  })}

                  {sortedFriends.length > FRIENDS_LIMIT ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: showAllFriends }}
                      onPress={() => setShowAllFriends((expanded) => !expanded)}
                      style={styles.viewMoreButton}
                    >
                      <Text style={styles.viewMoreText}>
                        {showAllFriends
                          ? 'Show less'
                          : `View all ${sortedFriends.length} friends`}
                      </Text>
                      <Text style={styles.chevron}>{showAllFriends ? '⌃' : '⌄'}</Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </View>

            {challengeError ? <Text style={styles.errorText}>{challengeError}</Text> : null}

            {incomingChallenges.length > 0 ? (
              <View style={styles.challengeSection}>
                <Text style={styles.sectionTitle}>Challenge Requests</Text>
                {incomingChallenges.map((challenge) => (
                  <View key={challenge.id} style={styles.challengeCard}>
                    <Text style={styles.challengeTitle}>
                      {challenge.challenger_display_name || challenge.challenger_username} challenged you
                    </Text>
                    <Text style={styles.challengeDetails}>
                      Earn {challenge.target_points.toLocaleString()} points in {challenge.duration_days} days
                    </Text>
                    <View style={styles.requestActions}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={respondingToChallenge === challenge.id}
                        onPress={() => void handleChallengeResponse(challenge, true)}
                        style={[styles.acceptChallengeButton, styles.requestAction]}
                      >
                        <Text style={styles.acceptChallengeText}>
                          {respondingToChallenge === challenge.id ? 'Saving...' : 'Accept'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={respondingToChallenge === challenge.id}
                        onPress={() => void handleChallengeResponse(challenge, false)}
                        style={[styles.declineChallengeButton, styles.requestAction]}
                      >
                        <Text style={styles.declineChallengeText}>Decline</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            {activeChallenges.length > 0 ? (
              <View style={styles.challengeSection}>
                <Text style={styles.sectionTitle}>Active Challenges</Text>
                {activeChallenges.map((challenge) => (
                  <ChallengeSummary
                    key={challenge.id}
                    challenge={challenge}
                    currentUserId={currentUserId}
                  />
                ))}
              </View>
            ) : null}

            {pastChallenges.length > 0 ? (
              <View style={styles.challengeSection}>
                <Text style={styles.sectionTitle}>Past Challenges</Text>
                {pastChallenges.map((challenge) => (
                  <ChallengeSummary
                    key={challenge.id}
                    challenge={challenge}
                    currentUserId={currentUserId}
                  />
                ))}
              </View>
            ) : null}
          </ScrollView>

          <BottomRibbon />
        </View>
      </SafeAreaView>

      <Modal
        visible={isAddFriendVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAddFriendVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Add a friend</Text>
                <Text style={styles.modalSubtitle}>Search by username</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close add friend"
                onPress={() => setIsAddFriendVisible(false)}
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </Pressable>
            </View>

            <TextInput
              accessibilityLabel="Search username"
              value={searchTerm}
              onChangeText={(value) => {
                setSearchTerm(value);
                setSearchError('');
                setSearchResults([]);
              }}
              onSubmitEditing={() => void handleSearch()}
              placeholder="Enter a username"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.searchInput}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleSearch()}
              disabled={isSearching}
              style={[styles.searchButton, isSearching && styles.disabledButton]}
            >
              <Text style={styles.searchButtonText}>
                {isSearching ? 'Searching...' : 'Search'}
              </Text>
            </Pressable>

            {searchError ? <Text style={styles.errorText}>{searchError}</Text> : null}
            <ScrollView
              style={styles.results}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {searchResults.map((profile) => {
                const actionLabel =
                  profile.relationship_status === 'friends'
                    ? 'Friends'
                    : profile.relationship_status === 'pending_sent'
                      ? 'Sent'
                      : profile.relationship_status === 'pending_received'
                        ? 'Check bell'
                        : isAddingFriend === profile.user_id
                          ? 'Sending...'
                          : 'Add';
                const isUnavailable = profile.relationship_status !== 'none';
                return (
                  <View key={profile.user_id} style={styles.resultRow}>
                    <ProfileAvatar
                      uri={profile.avatar_uri}
                      name={profile.display_name || profile.username}
                      size={42}
                    />
                    <View style={styles.friendInfo}>
                      <Text style={styles.displayName} numberOfLines={1}>
                        {profile.display_name || profile.username}
                      </Text>
                      <Text style={styles.username} numberOfLines={1}>
                        @{profile.username}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isUnavailable || isAddingFriend === profile.user_id}
                      onPress={() => void handleAddFriend(profile)}
                      style={[styles.addResultButton, isUnavailable && styles.addedButton]}
                    >
                      <Text style={[styles.addResultText, isUnavailable && styles.addedText]}>
                        {actionLabel}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
              {!isSearching && searchResults.length === 0 && !searchError ? (
                <Text style={styles.searchHint}>
                  Search for at least 2 characters of a username.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={challengeFriend !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setChallengeFriend(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.challengeModalHeading}>
                <Text style={styles.modalTitle}>New challenge</Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  For {challengeFriend?.display_name || challengeFriend?.username}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close challenge"
                onPress={() => setChallengeFriend(null)}
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Point goal</Text>
            <TextInput
              accessibilityLabel="Challenge point goal"
              value={challengePoints}
              onChangeText={setChallengePoints}
              keyboardType="number-pad"
              placeholder="100"
              style={styles.searchInput}
            />
            <Text style={styles.inputLabel}>Timeframe in days</Text>
            <TextInput
              accessibilityLabel="Challenge timeframe in days"
              value={challengeDays}
              onChangeText={setChallengeDays}
              keyboardType="number-pad"
              placeholder="7"
              style={styles.searchInput}
            />
            {challengeFormError ? <Text style={styles.errorText}>{challengeFormError}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setChallengeFriend(null)}
                style={[styles.modalActionButton, styles.cancelChallengeButton]}
              >
                <Text style={styles.cancelChallengeText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSendingChallenge}
                onPress={() => void handleCreateChallenge()}
                style={[styles.modalActionButton, styles.sendChallengeButton]}
              >
                <Text style={styles.sendChallengeText}>
                  {isSendingChallenge ? 'Sending...' : 'Send challenge'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScreenSwipe>
  );
}

function ChallengeSummary({
  challenge,
  currentUserId,
}: {
  challenge: PointChallengeRecord;
  currentUserId: string;
}) {
  const challengerName = challenge.challenger_display_name || challenge.challenger_username;
  const challengedName = challenge.challenged_display_name || challenge.challenged_username;
  const didCurrentUserWin =
    challenge.is_won === null
      ? null
      : challenge.challenged_id === currentUserId
        ? challenge.is_won
        : !challenge.is_won;
  const progress = Math.min(challenge.current_points / challenge.target_points, 1);
  const barColor =
    challenge.status === 'completed'
      ? didCurrentUserWin
        ? '#16a34a'
        : '#dc2626'
      : challenge.status === 'declined'
        ? '#9ca3af'
        : progress >= 1
          ? challenge.challenged_id === currentUserId
            ? '#16a34a'
            : '#dc2626'
          : '#2563eb';
  const statusText =
    challenge.status === 'declined'
      ? 'Declined'
      : challenge.status === 'completed'
        ? didCurrentUserWin
          ? 'You won'
          : 'You lost'
        : challenge.ends_at
          ? `Ends ${new Date(challenge.ends_at).toLocaleDateString()}`
          : 'In progress';

  return (
    <View style={styles.challengeCard}>
      <View style={[styles.challengeStatusBar, { backgroundColor: barColor }]} />
      <View style={styles.challengeSummaryHeader}>
        <Text style={styles.challengeTitle} numberOfLines={1}>
          {challengerName} → {challengedName}
        </Text>
        <Text style={[styles.challengeOutcome, { color: barColor }]}>{statusText}</Text>
      </View>
      <Text style={styles.challengeDetails}>
        {challengedName}: {challenge.current_points.toLocaleString()} / {challenge.target_points.toLocaleString()} points
      </Text>
      <View style={styles.progressTrack}>
        <View
          style={[styles.progressFill, { width: `${progress * 100}%`, backgroundColor: barColor }]}
        />
      </View>
      <Text style={styles.challengeTimeframe}>
        {challenge.duration_days} {challenge.duration_days === 1 ? 'day' : 'days'}
      </Text>
    </View>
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
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 120,
  },
  header: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  addFriendIconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: '#111827',
  },
  addFriendIconHorizontal: {
    position: 'absolute',
    width: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#ffffff',
  },
  addFriendIconVertical: {
    position: 'absolute',
    width: 2,
    height: 18,
    borderRadius: 1,
    backgroundColor: '#ffffff',
  },
  title: {
    color: '#111827',
    fontSize: 32,
    fontWeight: '700',
  },
  subtitle: {
    color: '#6b7280',
    fontSize: 15,
    marginTop: 6,
  },
  leaderboardCard: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: '#ffffff',
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 8,
    shadowColor: '#111827',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  leaderboardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#111827',
    fontSize: 21,
    fontWeight: '700',
  },
  friendCount: {
    color: '#6b7280',
    fontSize: 13,
    marginTop: 3,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 28,
  },
  emptyTitle: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyText: {
    color: '#6b7280',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 7,
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 14,
    lineHeight: 20,
    marginVertical: 10,
    textAlign: 'center',
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 70,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e7eb',
    gap: 6,
  },
  currentUserRow: {
    backgroundColor: '#ecfdf3',
    borderRadius: 12,
    borderTopWidth: 0,
    marginVertical: 4,
    paddingRight: 12,
  },
  rank: {
    width: 14,
    color: '#6b7280',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  friendInfo: {
    flex: 1,
    minWidth: 0,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  displayName: {
    flex: 1,
    minWidth: 0,
    color: '#111827',
    fontSize: 15,
    fontWeight: '600',
  },
  currentUserName: {
    color: '#166534',
  },
  username: {
    color: '#6b7280',
    fontSize: 13,
    marginTop: 3,
  },
  pointsBlock: {
    alignItems: 'flex-end',
    minWidth: 42,
  },
  points: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '700',
  },
  pointsLabel: {
    color: '#9ca3af',
    fontSize: 11,
    marginTop: 2,
  },
  moreButton: {
    width: 24,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  moreButtonText: {
    color: '#6b7280',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1,
  },
  friendMenu: {
    alignItems: 'flex-end',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e7eb',
    paddingVertical: 8,
  },
  unfriendButton: {
    borderRadius: 8,
    backgroundColor: '#fef2f2',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  unfriendText: {
    color: '#b91c1c',
    fontSize: 14,
    fontWeight: '600',
  },
  viewMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e7eb',
    paddingVertical: 14,
  },
  viewMoreText: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '600',
  },
  chevron: {
    color: '#6b7280',
    fontSize: 18,
    lineHeight: 18,
  },
  challengeButton: {
    width: 72,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#2563eb',
    paddingHorizontal: 4,
  },
  challengeButtonText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  challengedButton: {
    backgroundColor: '#fee2e2',
  },
  challengedButtonText: {
    color: '#b91c1c',
  },
  challengeSection: {
    width: '100%',
    maxWidth: 520,
    marginTop: 22,
  },
  challengeCard: {
    overflow: 'hidden',
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    padding: 14,
    shadowColor: '#111827',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  challengeStatusBar: {
    height: 5,
    marginHorizontal: -14,
    marginTop: -14,
    marginBottom: 12,
  },
  challengeSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  challengeTitle: {
    flex: 1,
    color: '#111827',
    fontSize: 15,
    fontWeight: '700',
  },
  challengeOutcome: {
    fontSize: 12,
    fontWeight: '700',
  },
  challengeDetails: {
    color: '#4b5563',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  progressTrack: {
    height: 8,
    overflow: 'hidden',
    marginTop: 12,
    borderRadius: 4,
    backgroundColor: '#e5e7eb',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  challengeTimeframe: {
    color: '#6b7280',
    fontSize: 12,
    marginTop: 7,
  },
  requestActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  requestAction: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 8,
    paddingVertical: 10,
  },
  acceptChallengeButton: {
    backgroundColor: '#dcfce7',
  },
  acceptChallengeText: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '700',
  },
  declineChallengeButton: {
    backgroundColor: '#fef2f2',
  },
  declineChallengeText: {
    color: '#b91c1c',
    fontSize: 14,
    fontWeight: '700',
  },
  challengeModalHeading: {
    flex: 1,
    minWidth: 0,
  },
  inputLabel: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 7,
    marginTop: 8,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  modalActionButton: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 10,
    paddingVertical: 12,
  },
  cancelChallengeButton: {
    backgroundColor: '#f3f4f6',
  },
  cancelChallengeText: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '600',
  },
  sendChallengeButton: {
    backgroundColor: '#2563eb',
  },
  sendChallengeText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.82,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    padding: 18,
  },
  modalCard: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  modalTitle: {
    color: '#111827',
    fontSize: 22,
    fontWeight: '700',
  },
  modalSubtitle: {
    color: '#6b7280',
    fontSize: 14,
    marginTop: 4,
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#f3f4f6',
  },
  closeButtonText: {
    color: '#4b5563',
    fontSize: 25,
    lineHeight: 28,
  },
  searchInput: {
    color: '#111827',
    fontSize: 16,
    backgroundColor: '#f9fafb',
    borderColor: '#d1d5db',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  searchButton: {
    alignItems: 'center',
    backgroundColor: '#111827',
    borderRadius: 10,
    marginTop: 10,
    paddingVertical: 12,
  },
  searchButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.6,
  },
  results: {
    flexShrink: 1,
    marginTop: 12,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e7eb',
  },
  addResultButton: {
    minWidth: 62,
    alignItems: 'center',
    backgroundColor: '#111827',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addResultText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  addedButton: {
    backgroundColor: '#f3f4f6',
  },
  addedText: {
    color: '#6b7280',
  },
  searchHint: {
    color: '#6b7280',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: 18,
  },
});
