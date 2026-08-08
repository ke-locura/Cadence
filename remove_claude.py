import re

def message_callback(message):
    return re.sub(
        rb'(?im)^Co-Authored-By:\s*Claude Opus 5\s*<noreply@anthropic\.com>\s*\r?\n?',
        b'',
        message,
    )