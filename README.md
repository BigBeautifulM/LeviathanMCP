# Leviathan MCP (`leviathan-mcp`)

레비아탄(`galrim-cyoa` v2) CYOA 프로젝트 JSON을 AI 에이전트에서 안전하게 조회·편집·검증·시뮬레이션할 수 있는 **stdio MCP 서버**입니다.

## 요구사항

- **Node.js 20 이상** (현재 PC: `v26.14.0` 설치 확인됨)
- 의존성 설치 (`npm.cmd install` 완료됨)

## Antigravity에 연결하는 방법 (`mcp_config.json`)

전역 설정 파일 `~/.gemini/config/mcp_config.json` (Windows 기준 `C:\Users\<사용자명>\.gemini\config\mcp_config.json`)에 아래 항목을 추가하고, Antigravity를 재시작하거나 MCP 서버를 다시 불러옵니다.

```json
{
  "mcpServers": {
    "leviathan": {
      "command": "node",
      "args": ["D:/CYOA/Leviathan-MCP/src/index.js"],
      "env": {
        "LEVIATHAN_WORKSPACE": "D:/CYOA/SF"
      }
    }
  }
}
```

> `LEVIATHAN_WORKSPACE`로 지정한 폴더 바깥의 파일은 보안상 접근할 수 없습니다.

## 제공 도구 (16종)

| 도구명 | 역할 |
| --- | --- |
| `leviathan_load_project` | 작업공간의 레비아탄 JSON을 메모리 세션으로 로드 |
| `leviathan_save_project` | 검증 후 JSON 파일 저장 |
| `leviathan_get_overview` | Base64 이미지를 제외한 경량 프로젝트 개요 조회 |
| `leviathan_get_section` | 특정 섹션과 하위 선택지·조건 상세 조회 |
| `leviathan_get_vn_scene` | 특정 VN 씬과 명령어 목록 조회 |
| `leviathan_upsert_scene` | 씬 생성·수정 |
| `leviathan_upsert_section` | 섹션 생성·수정 (`cond`, `veil`, `keep`, `min/max`, `cols` 등) |
| `leviathan_upsert_choice` | 선택지 생성·수정 (`delta`, `req`, `show`, `conflicts`, `afterTexts` 등) |
| `leviathan_upsert_story` | 스토리 조각 생성·수정 (`pre:<sceneId>`, 조건부 VN 연결) |
| `leviathan_upsert_point` | 포인트 생성·수정 |
| `leviathan_upsert_vn_scene` | VN 씬 생성·수정 및 명령어 추가 |
| `leviathan_attach_image` | 로컬 이미지를 Base64(`l:...`)로 인코딩해 선택지·섹션에 연결 |
| `leviathan_delete_entity` | 씬·섹션·선택지·스토리·포인트·VN 씬 삭제 |
| `leviathan_validate_and_simulate` | 참조 무결성 검증 + 선택지 조합별 포인트/섹션 노출/조건부 VN 시뮬레이션 |
| `leviathan_get_custom_css` | `project.theme.css` 조회, 문법·셀렉터(`#pc-<id>`) 진단, 선택지 셀렉터 목록 반환 |
| `leviathan_edit_custom_css` | `replace`·`append`·`patch`·`import_file` 방식으로 CSS 편집 및 외부 `.css` 파일 동기화 |

## 테스트 실행

```powershell
npm.cmd --prefix D:\CYOA\Leviathan-MCP test
```
