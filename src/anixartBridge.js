function isText(value, maxLength) {
  return typeof value === "string" && value.length <= maxLength;
}

function isBoolean(value) {
  return typeof value === "boolean";
}

function isRecord(value) {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

const text = value => isText(value, 1024);
const number = value => Number.isSafeInteger(value) && value >= 0;
const page = value => value === undefined || number(value);
const optionalBoolean = value => value === undefined || isBoolean(value);
const optionalFilterId = value => value == null || number(value);
const privacy = value => [0, 1, 2].includes(value);
const contactPrivacy = value => [0, 1].includes(value);
const fields = (value, validators) => isRecord(value) &&
  Object.keys(value).every(key => Object.hasOwn(validators, key)) &&
  Object.entries(validators).every(([key, validate]) => validate(value[key]));

const methods = {
  auth: { signIn: [value => fields(value, { login: text, password: text })] },
  channel: { blog: [number] },
  collection: { all: [page, number, number], get: [number], releases: [number, page] },
  collectionFavorite: { add: [number], delete: [number], get: [page] },
  discover: { commentsWeek: [], discussing: [], interesting: [], watching: [page] },
  episode: { episodes: [number, number, number], sources: [number, number], types: [number], watch: [number, number, page] },
  favorite: { add: [number], all: [number, number, page], delete: [number] },
  filter: {
    get: [
      value => fields(value, { sort: page, status_id: optionalFilterId, category_id: optionalFilterId }),
      page,
      optionalBoolean,
    ],
  },
  history: { add: [number, number, number], get: [page] },
  notification: { all: [page], count: [], deleteAll: [] },
  profile: { get: [number] },
  profileFriends: {
    get: [number, page],
    hide: [number],
    remove: [number],
    requestsLast: [value => value === "in" || value === "out", page],
    send: [number],
  },
  profileList: { add: [number, number], get: [number, page, page], getByProfile: [number, number, page, page] },
  profilePreference: {
    changeEmail: [value => fields(value, { current_password: text, current_email: text, new_email: text })],
    changeEmailVerify: [value => fields(value, { new_email: text, hash: text, code: number })],
    changeLogin: [text],
    changeLoginInfo: [],
    changePassword: [value => fields(value, { current_password: text, new_password: text })],
    my: [],
    privacyCountsEdit: [privacy],
    privacyFriendRequestsEdit: [contactPrivacy],
    privacySocialEdit: [privacy],
    privacyStatsEdit: [privacy],
    social: [],
    socialPagesEdit: [value => fields(value, {
      vkPage: text, tgPage: text, discordPage: text, instPage: text, ttPage: text,
    })],
    statusEdit: [text],
  },
  profileReleaseVote: { allReleaseVoted: [number, page] },
  related: { get: [number, page] },
  release: { get: [number, optionalBoolean] },
  releaseComment: { all: [number, page, page], replies: [number, page, page], vote: [number, value => [0, 1, 2].includes(value)] },
  search: { releases: [value => fields(value, { query: text, searchBy: page }), page] },
};

function validArguments(group, method, args) {
  if (typeof group !== "string" || typeof method !== "string" || !Object.hasOwn(methods, group) ||
      !Object.hasOwn(methods[group], method) || !Array.isArray(args)) {
    return false;
  }
  const validators = methods[group][method];
  return args.length <= validators.length && validators.every((validate, index) => validate(args[index]));
}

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

module.exports = { apiHosts, defaultApiHost, createEndpoints, isBoolean, isText, isRecord, validArguments };
