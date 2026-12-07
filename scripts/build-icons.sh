#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
developer=$(xcode-select -p)
ictool="$(dirname "$developer")/Applications/Icon Composer.app/Contents/Executables/ictool"

export_icon() {
    "$ictool" src/Ummka.icon --export-image --output-file "assets/img/$1.png" \
        --platform macOS --rendition Default --width "$2" --height "$2" --scale "$3"
}

export_icon favicon 32 2
export_icon apple-touch-icon 256 1
export_icon app-icon 512 1
