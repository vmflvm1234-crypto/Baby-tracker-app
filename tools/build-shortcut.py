"""'아기 기록' 단축어 파일 생성 (서명 전). 가져올 때 웹 앱 주소·비밀 키·누가(who)를 물어봅니다.
   아이폰은 서명된 파일만 가져올 수 있어요. Mac에서:  shortcuts sign -m anyone -i baby-record.shortcut -o 아기기록.shortcut"""
import plistlib, uuid, os

def tok(s):  # 일반 텍스트
    return {'Value': {'string': s}, 'WFSerializationType': 'WFTextTokenString'}
def var(name, out_uuid):  # 앞 동작 결과(매직 변수)
    return {'Value': {'string': '￼', 'attachmentsByRange': {'{0, 1}': {'OutputName': name, 'OutputUUID': out_uuid, 'Type': 'ActionOutput'}}},
            'WFSerializationType': 'WFTextTokenString'}
def field(k, v):
    return {'WFItemType': 0, 'WFKey': tok(k), 'WFValue': v}

U_KEY, U_WHO, U_ASK, U_URL = (str(uuid.uuid4()).upper() for _ in range(4))
actions = [
    {'WFWorkflowActionIdentifier': 'is.workflow.actions.gettext',
     'WFWorkflowActionParameters': {'UUID': U_KEY, 'WFTextActionText': '', 'CustomOutputName': '비밀 키'}},
    {'WFWorkflowActionIdentifier': 'is.workflow.actions.gettext',
     'WFWorkflowActionParameters': {'UUID': U_WHO, 'WFTextActionText': '아빠', 'CustomOutputName': '누가'}},
    {'WFWorkflowActionIdentifier': 'is.workflow.actions.ask',
     'WFWorkflowActionParameters': {'UUID': U_ASK, 'WFAskActionPrompt': '무엇을 기록할까요?', 'WFInputType': 'Text'}},
    {'WFWorkflowActionIdentifier': 'is.workflow.actions.downloadurl',
     'WFWorkflowActionParameters': {
         'UUID': U_URL, 'WFURL': '', 'WFHTTPMethod': 'POST', 'WFHTTPBodyType': 'JSON', 'ShowHeaders': False,
         'WFJSONValues': {'Value': {'WFDictionaryFieldValueItems': [
             field('key', var('비밀 키', U_KEY)), field('text', var('제공된 입력', U_ASK)), field('who', var('누가', U_WHO))]},
             'WFSerializationType': 'WFDictionaryFieldValue'}}},
    {'WFWorkflowActionIdentifier': 'is.workflow.actions.speaktext',
     'WFWorkflowActionParameters': {'WFText': var('URL의 콘텐츠', U_URL)}},
]
wf = {
    'WFWorkflowName': '아기 기록',
    'WFWorkflowClientVersion': '2605.0.5',
    'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4282601983, 'WFWorkflowIconGlyphNumber': 59511},
    'WFWorkflowTypes': [], 'WFWorkflowInputContentItemClasses': [], 'WFWorkflowHasShortcutInputVariables': False,
    'WFWorkflowImportQuestions': [
        {'ActionIndex': 3, 'Category': 'Parameter', 'ParameterKey': 'WFURL', 'DefaultValue': '',
         'Text': 'Siri 수신함 웹 앱 주소를 붙여넣으세요 (https://script.google.com/macros/s/…/exec)'},
        {'ActionIndex': 0, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '',
         'Text': '비밀 키를 붙여넣으세요 (Code.gs의 SECRET과 같은 값)'},
        {'ActionIndex': 1, 'Category': 'Parameter', 'ParameterKey': 'WFTextActionText', 'DefaultValue': '아빠',
         'Text': '누가 기록하나요? (아빠 / 엄마)'},
    ],
    'WFWorkflowActions': actions,
}
out = os.path.join(os.path.dirname(__file__), '..', 'shortcuts', 'baby-record.shortcut')
with open(out, 'wb') as f:
    plistlib.dump(wf, f, fmt=plistlib.FMT_BINARY)
print('shortcuts/baby-record.shortcut', os.path.getsize(out), 'bytes (서명 전)')
