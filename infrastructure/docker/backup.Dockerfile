FROM postgres:17-alpine

RUN apk add --no-cache curl restic

COPY infrastructure/docker/backup-scheduler.sh /usr/local/bin/backup-scheduler
RUN chmod 0755 /usr/local/bin/backup-scheduler

USER postgres
ENTRYPOINT ["/usr/local/bin/backup-scheduler"]
