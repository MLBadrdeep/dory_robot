"""OpenAI-compatible chat transport; credentials stay on the host."""
import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlparse
import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
SYSTEM = ('You are a friendly M5Stack lab companion. Reply in concise spoken English, '
          'at most 45 words, without markdown. You have no camera perception. '
          'Only claim hardware actions or measurements supported by actual tool results.')


def validate_base(base):
    base = base.rstrip('/')
    url = urlparse(base)
    if not url.hostname or url.username or url.password or url.query or url.fragment:
        raise ValueError('API base must be a URL without credentials, query or fragment')
    if url.scheme != 'https' and not (url.scheme == 'http' and url.hostname in {'localhost','127.0.0.1','::1'}):
        raise ValueError('Use HTTPS for remote APIs; HTTP is allowed only on loopback')
    return base


def settings():
    load_dotenv(ROOT / '.env', override=False)
    profile = os.getenv('DEVICE_PROFILE', 'cores3')
    if profile not in {'cores3', 'stackchan'}:
        raise ValueError('DEVICE_PROFILE must be cores3 or stackchan')
    model = os.getenv('LLM_MODEL', '').strip()
    if not model:
        raise ValueError('Set LLM_MODEL to the model ID offered by your provider')
    return {'base': validate_base(os.getenv('LLM_BASE_URL', 'http://127.0.0.1:1234/v1')),
            'model': model, 'key': os.getenv('LLM_API_KEY', ''), 'profile': profile}


def headers(config):
    return {'Authorization': 'Bearer ' + config['key']} if config['key'] else {}


def model_ids(client, config):
    response = client.get(config['base'] + '/models', headers=headers(config))
    response.raise_for_status()
    return [item['id'] for item in response.json()['data']]


def generation_options(tokens):
    # Models differ in supported sampling/token fields. An empty temperature omits it.
    result = {os.getenv('LLM_TOKEN_FIELD', 'max_tokens'): tokens}
    if set(result) - {'max_tokens', 'max_completion_tokens'}:
        raise ValueError('LLM_TOKEN_FIELD must be max_tokens or max_completion_tokens')
    if os.getenv('LLM_TEMPERATURE', '').strip():
        result['temperature'] = float(os.environ['LLM_TEMPERATURE'])
    return result


def reply(client, config, messages):
    response = client.post(config['base'] + '/chat/completions', headers=headers(config),
                           json={'model':config['model'], 'messages':messages, 'stream':False,
                                 **generation_options(1024)})
    response.raise_for_status()
    content = response.json()['choices'][0]['message'].get('content')
    if not isinstance(content, str) or not content.strip():
        raise ValueError('Model returned no final answer; check model and token settings')
    return content.strip()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--doctor', action='store_true', help='List models; no generated turn or hardware access')
    parser.add_argument('--prompt', help='Test a text-only turn without hardware')
    args = parser.parse_args()
    config = settings()
    with httpx.Client(timeout=180) as client:
        if args.doctor:
            print(json.dumps(model_ids(client, config), indent=2))
        elif args.prompt:
            print(reply(client, config, [{'role':'system','content':SYSTEM}, {'role':'user','content':args.prompt}]))
        else:
            parser.error('Use --doctor or --prompt')
