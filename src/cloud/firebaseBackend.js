import { docFromCatalog } from '../app/cloudProgress.js';

const REDIRECT_KEY = 'suloop:signin-redirect';
/** The progress of an account, levels in the order of the plan (see levels.js). */
const PROGRESS = 'progress2';
/** The progress of the first releases, levels in the order of the catalog; read to carry it over. */
const CATALOG_PROGRESS = 'progress';

function browserStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * What the game keeps in Firebase: sign-in with Google, the public profile and username of a
 * player, and their progress. The data model and who may touch what are in firestore.rules.
 *
 * @param {{ load: () => Promise<object>, storage?: Storage | null }} options load gives the
 *   Firebase pieces: { auth, authApi, db, store } (see firebase.js for the website's)
 */
export function createFirebaseBackend({ load, storage = browserStorage() }) {
  return {
    /** Whether the page left for Google's sign-in and has to pick the answer up. */
    hasPendingSignIn: () => storage?.getItem(REDIRECT_KEY) === '1',

    /** @returns {Promise<() => void>} */
    async watchAuth(listener) {
      const { auth, authApi } = await load();
      // A sign-in that went through a redirect finishes here; its result arrives as a user.
      storage?.removeItem(REDIRECT_KEY);
      authApi.getRedirectResult(auth).catch(() => {});
      return authApi.onAuthStateChanged(auth, (user) => {
        listener(user ? { uid: user.uid, name: user.displayName } : null);
      });
    },

    async signIn() {
      const { auth, authApi } = await load();
      const provider = new authApi.GoogleAuthProvider();
      try {
        await authApi.signInWithPopup(auth, provider);
      } catch (error) {
        // Some browsers (and home-screen apps) block the pop-up; go through a redirect there.
        const blocked = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'];
        if (!blocked.includes(error?.code)) throw error;
        try {
          storage?.setItem(REDIRECT_KEY, '1');
        } catch {
          // Without it the page cannot tell it is coming back from Google.
        }
        await authApi.signInWithRedirect(auth, provider);
      }
    },

    async signOut() {
      const { auth, authApi } = await load();
      await authApi.signOut(auth);
    },

    async readProfile(uid) {
      const { db, store } = await load();
      const snapshot = await store.getDoc(store.doc(db, 'profiles', uid));
      return snapshot.exists() ? { username: snapshot.data().username } : null;
    },

    /** The name and the profile are written together, so a name never has two owners. */
    async claimUsername(uid, username) {
      const { db, store } = await load();
      const lower = username.toLowerCase();
      await store.runTransaction(db, async (transaction) => {
        const nameRef = store.doc(db, 'usernames', lower);
        if ((await transaction.get(nameRef)).exists()) {
          throw Object.assign(new Error('Username taken'), { code: 'username-taken' });
        }
        transaction.set(nameRef, { uid });
        transaction.set(store.doc(db, 'profiles', uid), {
          username,
          usernameLower: lower,
          createdAt: store.serverTimestamp()
        });
      });
    },

    /**
     * Reads the progress document, lets `update` make the new one, and writes it. The document is
     * progress2/{uid}, in the order of the plan; an account that only has the one of the first
     * releases (progress/{uid}, in the order of the catalog) starts from that one, carried over.
     * The old document is left as it is, for the versions of the app that still read it.
     */
    async updateProgress(uid, update) {
      const { db, store } = await load();
      const ref = store.doc(db, PROGRESS, uid);
      const oldRef = store.doc(db, CATALOG_PROGRESS, uid);
      await store.runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(ref);
        let current = snapshot.exists() ? snapshot.data() : null;
        if (current === null) {
          const old = await transaction.get(oldRef);
          if (old.exists()) current = docFromCatalog(old.data());
        }
        const doc = update(current);
        transaction.set(ref, { ...doc, updatedAt: store.serverTimestamp() });
      });
    },

    /** Removes what is kept for the account: the progress, the profile and the username. */
    async deleteData(uid) {
      const { db, store } = await load();
      const profile = await this.readProfile(uid);
      const batch = store.writeBatch(db);
      batch.delete(store.doc(db, PROGRESS, uid));
      batch.delete(store.doc(db, CATALOG_PROGRESS, uid));
      batch.delete(store.doc(db, 'profiles', uid));
      if (profile) batch.delete(store.doc(db, 'usernames', profile.username.toLowerCase()));
      await batch.commit();
    },

    async deleteAccount(uid) {
      const { auth, authApi } = await load();
      await this.deleteData(uid);
      // Deleting an account needs a recent sign-in; the caller shows the error.
      await authApi.deleteUser(auth.currentUser);
    }
  };
}
