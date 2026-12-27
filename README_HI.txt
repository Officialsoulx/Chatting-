SOULX CHATTERBOX - BACKEND BUILD PACKAGE

Is package mein original app HTML, intro video ko offline chalane ke liye local asset, Supabase Edge Function ka rebuilt source, SQL schema/migration aur diye gaye Firebase rules hain.

IMPORTANT: Isko abhi complete production-ready ya fully integrated kehna sahi nahi hoga. Uploaded Supabase dashboard snapshot mein rapid-handler ka code sirf 48 lines tak dikh raha tha aur request handler beech mein truncate tha. Isliye original deployed function ko exact restore karna mumkin nahi tha. Naya handler ek server-side foundation hai; original HTML ke har legacy UI action ko is API se wire aur real accounts ke saath test karna abhi baaki hai.

OFFLINE INTRO:
- index.html aur assets folder ko ek hi deployment folder mein rakhein.
- Intro source relative path assets/SOULX_INTRO.mp4 hai. Internet ke bina bhi local hosted app assets available hone par play ho sakta hai.
- Pehli baar sound ke saath play ke liye user tap zaroori ho sakta hai (browser autoplay policy).

SUPABASE DEPLOYMENT:
1. SQL Editor mein supabase/migrations/001_soulx_schema.sql run karein.
2. Edge Function rapid-handler deploy karein.
3. Secrets set karein: FIREBASE_PROJECT_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
4. SECRET_KEY_SUPABASE naam legacy compatibility ke liye accepted hai; recommended SUPABASE_SERVICE_ROLE_KEY hai.
5. Firebase ID token Authorization: Bearer <idToken> ke roop mein bhejein.

ACTIONS IN EDGE FUNCTION:
- health
- register-account
- username-search
- send-message
- get-account-policy
- set-account-policy (Firebase custom claim admin=true ya soulxAdmin=true required)

ACCOUNT LIMIT:
- Default 2 accounts per normalized email SQL table mein set hai.
- Email-specific override set-account-policy action se set ho sakta hai.
- IMPORTANT: Firebase Auth account creation ko signup ke moment par rokne ke liye Firebase Admin SDK / trusted signup gateway / Auth blocking function integration chahiye. Yeh handler registration ke baad app access gate enforce karne ke liye hai; Firebase Auth mein account banne ko khud se prevent nahi karta.

SECURITY NOTES:
- Service role key kabhi HTML/browser mein mat daalein.
- Firebase Admin custom claim server-side set karein; client se admin role accept na karein.
- CORS abhi '*' hai; production mein apne exact domain tak restrict karein.
- Existing Firebase RTDB rules aur Firestore rules alag products hain. Dono ko ek doosre ka replacement na samjhein.

NEXT REQUIRED VERIFICATION:
- Supabase project mein SQL migration aur Edge Function deploy karna.
- App frontend ke login/signup, username search, conversation creation/listening, send/receive messaging aur admin settings ko endpoint ke saath integrate karna.
- Two separate authenticated test accounts/devices se live tests.
- Firebase Storage Rules, RTDB paths, Cloud Functions/LiveKit secrets aur push notifications ki configuration verify karna.
