SOULX CHATTERBOX — UPDATED SOURCE PACKAGE

इस package में existing UI और assets को रखते हुए friend-first chat, friends-only group member selection, admin Privacy Policy editor और rich Contact Us editor जोड़े गए हैं।

Admin code: BASS@0987
इसे Firebase Functions secret SOULX_ADMIN_ACCESS_CODE में set करें। इसे HTML/JS में hardcode नहीं किया गया है। SOULX_ADMIN_UID में owner Firebase Auth UID देना अनिवार्य है।

मुख्य files:
- index.html — app frontend
- firebase/database.rules.json — Realtime Database rules
- functions/index.js — secure admin verification और directory repair functions
- assets/SOULX_INTRO.mp4 — intro video
- FRIEND_FIRST_PRIVACY_CONTACT_UPDATE_HI.txt — changes और limits
- FINAL_FIX_AND_DEPLOY_HI.txt — deployment guide

ध्यान दें: source-level syntax validation live deployment या real provider testing के बराबर नहीं है। Google/Email/Phone auth, SMS OTP, Firebase Storage uploads, notifications और multi-device chat को deploy के बाद test करना जरूरी है। पुराने Firebase accounts और data को delete नहीं करें।
