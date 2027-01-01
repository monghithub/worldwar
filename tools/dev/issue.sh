#!/usr/bin/env bash
# Crea un issue de mejora y devuelve su número. Uso: issue.sh <tema> <título> <texto>
gh issue create --label enhancement --label "tema: $1" --title "$2" --body "$3" | grep -o '[0-9]*$'
