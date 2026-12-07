// Maximum positional arguments per method. SDK request options stay in the main process.
const methods = {
  auth: { signIn: 1 },
  channel: { blog: 1 },
  collection: { all: 3, get: 1, releases: 2 },
  collectionFavorite: { add: 1, delete: 1, get: 1 },
  discover: { commentsWeek: 0, discussing: 0, interesting: 0, watching: 1 },
  episode: { episodes: 3, sources: 2, types: 1, watch: 3 },
  favorite: { add: 1, all: 3, delete: 1 },
  filter: { get: 3 },
  history: { add: 3, get: 1 },
  notification: { all: 1, count: 0, deleteAll: 0 },
  profile: { get: 1 },
  profileFriends: { get: 2, hide: 1, remove: 1, requestsLast: 2, send: 1 },
  profileList: { add: 2, get: 3, getByProfile: 4 },
  profilePreference: {
    changeEmail: 1,
    changeEmailVerify: 1,
    changeLogin: 1,
    changeLoginInfo: 0,
    changePassword: 1,
    my: 0,
    privacyCountsEdit: 1,
    privacyFriendRequestsEdit: 1,
    privacySocialEdit: 1,
    privacyStatsEdit: 1,
    social: 0,
    socialPagesEdit: 1,
    statusEdit: 1,
  },
  profileReleaseVote: { allReleaseVoted: 2 },
  related: { get: 2 },
  release: { get: 2 },
  releaseComment: { all: 3, replies: 3, vote: 2 },
  search: { releases: 2 },
};

const defaultApiHost = "api-s.anixsekai.com";
const apiHosts = [defaultApiHost, "api.anixart.app", "api.anixart.tv", "api.anixsekai.com"];

function createEndpoints(invoke) {
  return Object.fromEntries(Object.entries(methods).map(([group, entries]) => [
    group,
    Object.fromEntries(Object.keys(entries).map(method => [
      method,
      (...args) => invoke(group, method, args),
    ])),
  ]));
}

module.exports = { apiHosts, defaultApiHost, createEndpoints, methods };
