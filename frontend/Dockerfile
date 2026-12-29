#Start from a small web server
FROM nginx:1.30-alpine-slim

#Our settings: file types and "always check for new files"
COPY nginx.conf /etc/nginx/conf.d/default.conf

#The website: 3 pages and their folders
COPY *.html /usr/share/nginx/html/
COPY css /usr/share/nginx/html/css
COPY fonts /usr/share/nginx/html/fonts
COPY images /usr/share/nginx/html/images
COPY js /usr/share/nginx/html/js
COPY vendor /usr/share/nginx/html/vendor

EXPOSE 80
