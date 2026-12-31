#!/bin/sh
# Renders one art script: art/run.sh cover_punktewand out.png 1200 256 [more arguments]
name=$1; shift
exec "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" --factory-startup -b -P "art/$name.py" -- "$1" "$2" "$3" "${FONT:-art/fonts/title.ttf}" "$4"
