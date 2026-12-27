#!/bin/bash
# Starts postgres (if down), GoTrue, PostgREST and the gateway for the local stand-in.
cd ${LOCALSB:-$HOME/localsb}; . ./keys.env
pgrep -f "embedded-postgres.*postgres -D" >/dev/null || ./pg.sh start
pkill -f "auth/auth" ; pkill -f "./postgrest" ; pkill -f gateway.mjs; sleep 1
export GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:54329/postgres?sslmode=disable" \
 GOTRUE_DB_NAMESPACE=auth GOTRUE_JWT_SECRET=$JWT_SECRET GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
 GOTRUE_JWT_ADMIN_ROLES=service_role API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 GOTRUE_SITE_URL=http://127.0.0.1:8090 GOTRUE_URI_ALLOW_LIST="http://127.0.0.1:8090/**" \
 GOTRUE_API_HOST=127.0.0.1 PORT=9999 GOTRUE_DISABLE_SIGNUP=false GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true \
 GOTRUE_EXTERNAL_PHONE_ENABLED=true GOTRUE_SMS_AUTOCONFIRM=false GOTRUE_SMS_OTP_EXP=${OTP_EXP:-60} GOTRUE_SMS_OTP_LENGTH=6 GOTRUE_SMS_MAX_FREQUENCY=${SMS_FREQ:-5s} \
 GOTRUE_RATE_LIMIT_SMS_SENT=1000 GOTRUE_RATE_LIMIT_VERIFY=1000 GOTRUE_RATE_LIMIT_TOKEN_REFRESH=1000 GOTRUE_RATE_LIMIT_OTP=1000 GOTRUE_RATE_LIMIT_HEADER="" \
 GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=false GOTRUE_PASSWORD_MIN_LENGTH=8 \
 GOTRUE_HOOK_SEND_SMS_ENABLED=true GOTRUE_HOOK_SEND_SMS_URI=http://localhost:54400/sms GOTRUE_HOOK_SEND_SMS_SECRETS=$HOOK_SECRET GOTRUE_LOG_LEVEL=warn \
 GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=${BEFORE_USER_CREATED:-true} GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/public/hook_before_user_created
setsid ./auth/auth > auth.log 2>&1 < /dev/null &
PGRST_DB_URI="postgres://authenticator@127.0.0.1:54329/postgres" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$JWT_SECRET PGRST_SERVER_PORT=3001 PGRST_DB_POOL=10 \
 setsid ./postgrest > pgrst.log 2>&1 < /dev/null &
setsid node gateway.mjs > gw.log 2>&1 < /dev/null &
sleep 4; curl -s http://127.0.0.1:54321/auth/v1/health; echo; curl -s -o /dev/null -w "rest %{http_code}\n" -H "apikey: $ANON_KEY" http://127.0.0.1:54321/rest/v1/
