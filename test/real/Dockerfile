FROM docker.io/library/node:22
RUN mkdir /h && cd /h && npm init -y >/dev/null && npm i playwright-core@1 >/dev/null
RUN apt-get update -qq && apt-get install -y -qq xvfb xauth libgtk-3-0 libnotify4 libnss3 libxss1 libxtst6 libatspi2.0-0 libsecret-1-0 libgbm1 libasound2 xdg-utils dbus fonts-noto-cjk fonts-noto-color-emoji openbox xdotool >/dev/null
