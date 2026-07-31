           
                                                                             
                                                                          
 
                                    
                         
                                                  
                                                                     
                               
                                                          
                    
                                                                          
 
                                                                             
                              
 
                                                                           
                                                                             
                                                                              
                                                                 
                                                                             
set -euo pipefail

APP_HOME="${APP_HOME:-/app}"
PGDATA="${PGDATA:-/var/lib/postgresql/data}"
PG_SOCKET_DIR="${PG_SOCKET_DIR:-/var/run/postgresql}"
PG_LOG="${PG_LOG:-/var/log/postgresql/strata.log}"

DB_HOST="${DATABASE_HOST:-127.0.0.1}"
DB_PORT="${DATABASE_PORT:-5432}"
DB_NAME="${DATABASE_NAME:-strata}"
DB_USER="${DATABASE_USER:-strata}"
DB_PASSWORD="${DATABASE_PASSWORD:-}"
GRACE_SECONDS="${SHUTDOWN_GRACE_SECONDS:-10}"
                                                                            
                                                                          
                                                                    
REPORT_STORAGE_PATH="$PGDATA/strata-reports"
                                                                           
                                                                  
KILL_AFTER_SECONDS=$((GRACE_SECONDS * 2))

API_PID=""

log()  { printf '%s [entrypoint] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
fail() { log "FATAL: $*"; exit 1; }

running_as_root() { [ "$(id -u)" = "0" ]; }

                                                                              
                
as_postgres() {
  if running_as_root; then
    su postgres -s /bin/bash -c "$1"
  else
    bash -c "$1"
  fi
}

                                                                           
                                                                       
prepare_directory() {
  if running_as_root; then
    install -d -o postgres -g postgres -m "$2" "$1"
  else
    install -d -m "$2" "$1"
  fi
}

shutdown() {
  trap - TERM INT
  log "termination signal received; beginning the shutdown path"

  if [ -n "$API_PID" ] && kill -0 "$API_PID" 2>/dev/null; then
    log "forwarding the termination signal to the API process group"
                                                                     
                                                 
    kill -TERM -- -"$API_PID" 2>/dev/null || kill -TERM "$API_PID" 2>/dev/null || true

    waited=0
    while kill -0 "$API_PID" 2>/dev/null && [ "$waited" -lt "$KILL_AFTER_SECONDS" ]; do
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$API_PID" 2>/dev/null; then
      log "the API did not exit within ${KILL_AFTER_SECONDS}s; sending SIGKILL"
      kill -KILL -- -"$API_PID" 2>/dev/null || kill -KILL "$API_PID" 2>/dev/null || true
    fi
    wait "$API_PID" 2>/dev/null || true
    log "the API process has stopped"
  fi

  if [ -s "$PGDATA/PG_VERSION" ]; then
    log "stopping PostgreSQL"
    as_postgres "pg_ctl -D '$PGDATA' -m fast -w -t 30 stop" \
      || log "PostgreSQL did not stop cleanly; its next start will run crash recovery"
  fi

  log "shutdown complete"
  exit 0
}

                                                                        
trap shutdown TERM INT

if [ -z "$DB_PASSWORD" ]; then
  fail "DATABASE_PASSWORD is not set; the application role cannot be created or authenticated"
fi

prepare_directory "$PGDATA" 700
prepare_directory "$PG_SOCKET_DIR" 2775
prepare_directory "$(dirname "$PG_LOG")" 755
touch "$PG_LOG" 2>/dev/null || true
if running_as_root; then
  chown postgres:postgres "$PG_LOG" 2>/dev/null || true
fi

                                                                            
log "stage 1/7: preparing the PostgreSQL data directory at $PGDATA"
if [ -s "$PGDATA/PG_VERSION" ]; then
  log "stage 1/7: an existing cluster was found; it will be reused unchanged"
else
  if [ -n "$(ls -A "$PGDATA" 2>/dev/null)" ]; then
    fail "the data directory $PGDATA is not empty and holds no cluster marker; refusing to initialise over it"
  fi
  log "stage 1/7: initialising a new cluster with UTF-8 encoding and the C locale"
  as_postgres "initdb -D '$PGDATA' -E UTF8 --locale=C --auth-local=trust --auth-host=scram-sha-256"
fi

                                                                             
log "stage 2/7: starting PostgreSQL on the loopback interface and the local socket"
as_postgres "pg_ctl -D '$PGDATA' -l '$PG_LOG' -w -t 60 -o \"-c listen_addresses=127.0.0.1 -c port=$DB_PORT -c unix_socket_directories=$PG_SOCKET_DIR\" start"

                                                                             
log "stage 3/7: waiting for PostgreSQL to accept connections"
attempt=0
until as_postgres "pg_isready -h '$PG_SOCKET_DIR' -p $DB_PORT -U postgres -d postgres" >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    tail -n 20 "$PG_LOG" >&2 || true
    fail "PostgreSQL did not accept connections within 60 seconds"
  fi
  sleep 1
done

                                                                             
log "stage 4/7: ensuring the application role and the application database exist"
if as_postgres "psql -h '$PG_SOCKET_DIR' -p $DB_PORT -U postgres -d postgres -tAc \"SELECT 1 FROM pg_roles WHERE rolname = '$DB_USER'\"" | grep -q 1; then
  log "stage 4/7: the role $DB_USER already exists"
else
  log "stage 4/7: creating the role $DB_USER"
                                                                             
                                         
  printf '%s\n%s\n' "$DB_PASSWORD" "$DB_PASSWORD" \
    | as_postgres "createuser -h '$PG_SOCKET_DIR' -p $DB_PORT -U postgres --login --no-superuser --no-createdb --no-createrole --pwprompt '$DB_USER'"
fi

if as_postgres "psql -h '$PG_SOCKET_DIR' -p $DB_PORT -U postgres -d postgres -tAc \"SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'\"" | grep -q 1; then
  log "stage 4/7: the database $DB_NAME already exists"
else
  log "stage 4/7: creating the database $DB_NAME owned by $DB_USER"
  as_postgres "createdb -h '$PG_SOCKET_DIR' -p $DB_PORT -U postgres --owner='$DB_USER' '$DB_NAME'"
fi

                                                                             
log "stage 5/7: applying pending database migrations"
cd "$APP_HOME"
                                                                            
                                                           
export DATABASE_HOST="$DB_HOST"
export DATABASE_PORT="$DB_PORT"
export DATABASE_NAME="$DB_NAME"
export DATABASE_USER="$DB_USER"
export DATABASE_PASSWORD="$DB_PASSWORD"
export REPORT_STORAGE_PATH="$REPORT_STORAGE_PATH"
if ! npm run migration:run; then
  log "FATAL: the migration runner failed; the API will not start against an unmigrated schema"
  exit 1
fi
log "stage 5/7: the schema is up to date"

                                                                              
log "stage 6/7: seeding the demonstration set when it is not there yet"
                                                                               
                                                                           
                                                                             
                                                                               
if npm run seed:if-absent; then
  log "stage 6/7: the demonstration set is in place"
else
  log "stage 6/7: the demonstration set was not written; the service starts without it"
fi

                                                                              
                                                                              
                                                                       
                                                                          
                         
if [ "$#" -eq 0 ]; then
  set -- npm run start:prod
fi

log "stage 7/7: running $*"
setsid "$@" &
API_PID=$!;

set +e
wait "$API_PID"
API_STATUS=$?
set -e

log "the API process exited with status $API_STATUS"

                                                                        
if [ -s "$PGDATA/PG_VERSION" ]; then
  log "stopping PostgreSQL"
  as_postgres "pg_ctl -D '$PGDATA' -m fast -w -t 30 stop" \
    || log "PostgreSQL did not stop cleanly; its next start will run crash recovery"
fi

exit "$API_STATUS"
