; jotit — append one line to README.md on the eureka branch.
;   jotit #text here
;   jotit #text here <branch>
; With no branch argument the write goes to eureka.

bits 64
default rel

FILE_MAX equ 200000
RESP_MAX equ 400000
B64_MAX  equ 300000
BODY_MAX equ 320000

extern ExitProcess
extern GetCommandLineW
extern CommandLineToArgvW
extern LocalFree
extern GetStdHandle
extern GetFileType
extern WriteFile
extern WideCharToMultiByte
extern CredReadW
extern CredFree
extern WinHttpOpen
extern WinHttpConnect
extern WinHttpOpenRequest
extern WinHttpAddRequestHeaders
extern WinHttpSendRequest
extern WinHttpReceiveResponse
extern WinHttpQueryHeaders
extern WinHttpReadData
extern WinHttpCloseHandle
extern WinHttpSetTimeouts
extern WinHttpSetOption
extern MessageBoxW

section .data

alpha: db "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", 0

m_usage: db "usage: jotit #text", 10, 0
m_nothing: db "nothing to jot", 10, 0
m_quote: db "unclosed quote", 10, 0
m_long: db "line too long", 10, 0
m_token: db "no github token", 10, 0
m_branch: db "bad branch", 10, 0
m_req: db "github request failed", 10, 0
m_auth: db "github rejected the token", 10, 0
m_missing: db "readme not found", 10, 0
m_status: db "github status ", 0
m_sha: db "missing sha", 10, 0
m_content: db "missing content", 10, 0
m_big: db "readme too big", 10, 0
m_b64: db "bad base64", 10, 0
m_self: db "selftest failed", 10, 0
m_ok: db "jotted", 10, 0
m_cmd: db "bad command line", 10, 0

h_auth: db "Authorization: Bearer ", 0
h_tail: db 13, 10, "User-Agent: jotit", 13, 10
        db "Accept: application/vnd.github+json", 13, 10
        db "Content-Type: application/json", 13, 10, 0

path_prefix: db "/repos/LucasStrand/lemme-jot-that-down-real-quick/contents/README.md?ref=", 0
default_branch: db "eureka", 0

j_pre: db '{"message":"jot","content":"', 0
j_mid: db '","sha":"', 0
j_br:  db '","branch":"', 0
j_end: db '"}', 0

k_sha: db '"sha"', 0
k_content: db '"content"', 0

s_ab: db "ab", 0
s_hello: db "hello", 0
e_ab: db "YWI=", 0
e_hello: db "aGVsbG8=", 0
e_text: db "text here", 0
e_world: db "hello world", 0
e_plain: db "plain", 0
e_sha: db "0123456789abcdef0123456789abcdef01234567", 0
s_round: db "Make a jot", 10, "line", 0

mini_json:
    db '{"sha":"0123456789abcdef0123456789abcdef01234567","content":"YQ=='
    db 5Ch, "n", '"}', 0

w_get: dw 'G','E','T', 0
w_put: dw 'P','U','T', 0
w_agent: dw 'j','o','t','i','t', 0
w_server: dw 'a','p','i','.','g','i','t','h','u','b','.','c','o','m', 0
w_title: dw 'j','o','t','i','t', 0
w_selftest: dw '-','-','s','e','l','f','t','e','s','t', 0
w_cred1: dw 'g','h',':','g','i','t','h','u','b','.','c','o','m',':','L','u','c','a','s','S','t','r','a','n','d', 0
w_cred2: dw 'g','h',':','g','i','t','h','u','b','.','c','o','m',':', 0

p_quote:
    dw 'i','n','p','u','t',':','/','/','"','t','e','x','t',' ','h','e','r','e','"', 0
p_enc:
    dw 'i','n','p','u','t',':','/','/','h','e','l','l','o','%','2','0','w','o','r','l','d', 0
p_plain:
    dw 'p','l','a','i','n', 0
p_hash:
    dw '#','t','e','x','t',' ','h','e','r','e', 0

cred_targets:
    dq w_cred1
    dq w_cred2
    dq 0

section .bss

dtable: resb 256
token: resb 512
text_utf8: resb 16384
text_len: resq 1
branch_ascii: resb 128
argw: resw 8192
pathw: resw 1024
hdr: resw 2048
sha_buf: resb 48
resp: resb RESP_MAX
resp_len: resq 1
filebuf: resb FILE_MAX
file_len: resq 1
b64buf: resb B64_MAX
b64_len: resq 1
body: resb BODY_MAX
body_len: resq 1
nl_cr: resb 1
msgbuf: resb 64
retries: resd 1

section .text

global start

start:
    cld
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    push r12
    sub rsp, 0x38
    call init_dtable
    call GetCommandLineW
    mov rcx, rax
    lea rdx, [rbp-0x30]
    call CommandLineToArgvW
    test rax, rax
    jnz .have
    lea rcx, [rel m_cmd]
    call fail_msg
.have:
    mov rbx, rax
    mov r12d, [rbp-0x30]
    cmp r12d, 2
    jl .usage
    mov rcx, [rbx+8]
    lea rdx, [rel w_selftest]
    call wceq
    test eax, eax
    jz .args
    mov rcx, rbx
    call LocalFree
    call selftest
.args:
    mov rsi, [rbx+8]
    lea rdi, [rel argw]
    mov ecx, 8191
.carg:
    movzx eax, word [rsi]
    mov [rdi], ax
    test eax, eax
    jz .cargd
    add rsi, 2
    add rdi, 2
    dec ecx
    jnz .carg
    lea rcx, [rel m_long]
    call fail_msg
.cargd:
    cmp r12d, 3
    jl .defb
    mov rcx, [rbx+16]
    call branch_from_wide
    jmp .free
.defb:
    lea rcx, [rel default_branch]
    lea rdx, [rel branch_ascii]
.cdb:
    mov al, [rcx]
    mov [rdx], al
    inc rcx
    inc rdx
    test al, al
    jnz .cdb
.free:
    mov rcx, rbx
    call LocalFree
    call validate_branch
    test eax, eax
    jnz .par
    lea rcx, [rel m_branch]
    call fail_msg
.par:
    lea rcx, [rel argw]
    call parse_jot
    test eax, eax
    jnz .go
    lea rcx, [rel m_nothing]
    call fail_msg
.go:
    call do_jot
    lea rcx, [rel m_ok]
    call write_out
    call wipe_token
    xor ecx, ecx
    call ExitProcess
.usage:
    mov rcx, rbx
    call LocalFree
    lea rcx, [rel m_usage]
    call fail_msg

selftest:
    push rbp
    mov rbp, rsp
    sub rsp, 0x20
    lea rcx, [rel s_ab]
    mov edx, 2
    lea r8, [rel b64buf]
    mov r9d, B64_MAX
    call b64_encode
    cmp eax, -1
    je .bad
    lea rcx, [rel b64buf]
    lea rdx, [rel e_ab]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel s_hello]
    mov edx, 5
    lea r8, [rel b64buf]
    mov r9d, B64_MAX
    call b64_encode
    lea rcx, [rel b64buf]
    lea rdx, [rel e_hello]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel e_hello]
    mov edx, 8
    lea r8, [rel filebuf]
    mov r9d, FILE_MAX
    call b64_decode
    cmp eax, 5
    jne .bad
    mov byte [rel filebuf+5], 0
    lea rcx, [rel filebuf]
    lea rdx, [rel s_hello]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel s_round]
    mov edx, 15
    lea r8, [rel b64buf]
    mov r9d, B64_MAX
    call b64_encode
    cmp eax, -1
    je .bad
    mov r12d, eax
    lea rcx, [rel b64buf]
    mov edx, r12d
    lea r8, [rel filebuf]
    mov r9d, FILE_MAX
    call b64_decode
    cmp eax, 15
    jne .bad
    lea rcx, [rel p_quote]
    call parse_jot
    test eax, eax
    jz .bad
    lea rcx, [rel text_utf8]
    lea rdx, [rel e_text]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel p_enc]
    call parse_jot
    lea rcx, [rel text_utf8]
    lea rdx, [rel e_world]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel p_plain]
    call parse_jot
    lea rcx, [rel text_utf8]
    lea rdx, [rel e_plain]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel p_hash]
    call parse_jot
    lea rcx, [rel text_utf8]
    lea rdx, [rel e_text]
    lea r8, [rel m_self]
    call expect_eq
    lea rsi, [rel mini_json]
    lea rdi, [rel resp]
    xor ecx, ecx
.mj:
    mov al, [rsi+rcx]
    mov [rdi+rcx], al
    inc ecx
    test al, al
    jnz .mj
    dec ecx
    movsxd rcx, ecx
    mov [rel resp_len], rcx
    lea rcx, [rel k_sha]
    mov edx, 5
    call find_key
    test rax, rax
    jz .bad
    mov rcx, rax
    call copy_sha
    test eax, eax
    jz .bad
    lea rcx, [rel sha_buf]
    lea rdx, [rel e_sha]
    lea r8, [rel m_self]
    call expect_eq
    lea rcx, [rel k_content]
    mov edx, 9
    call find_key
    test rax, rax
    jz .bad
    mov rcx, rax
    lea rdx, [rel b64buf]
    mov r8d, B64_MAX
    call unescape
    cmp eax, -1
    je .bad
    mov r12d, eax
    lea rcx, [rel b64buf]
    mov edx, r12d
    lea r8, [rel filebuf]
    mov r9d, FILE_MAX
    call b64_decode
    cmp eax, 1
    jne .bad
    cmp byte [rel filebuf], 'a'
    jne .bad
    xor ecx, ecx
    call ExitProcess
.bad:
    lea rcx, [rel m_self]
    call fail_msg

expect_eq:
    push rbp
    mov rbp, rsp
    mov r9, r8
.l:
    mov al, [rcx]
    cmp al, [rdx]
    jne .bad
    test al, al
    jz .ok
    inc rcx
    inc rdx
    jmp .l
.ok:
    pop rbp
    ret
.bad:
    mov rcx, r9
    call fail_msg

init_dtable:
    push rdi
    lea rdi, [rel dtable]
    mov ecx, 256
    mov al, 0xFF
    cld
    rep stosb
    xor eax, eax
    lea rdx, [rel dtable]
    lea rsi, [rel alpha]
.l:
    movzx ecx, byte [rsi+rax]
    test cl, cl
    jz .d
    mov [rdx+rcx], al
    inc eax
    jmp .l
.d:
    pop rdi
    ret

wceq:
.l:
    movzx eax, word [rcx]
    cmp ax, [rdx]
    jne .no
    test ax, ax
    jz .yes
    add rcx, 2
    add rdx, 2
    jmp .l
.yes:
    mov eax, 1
    ret
.no:
    xor eax, eax
    ret

branch_from_wide:
    push rbp
    mov rbp, rsp
    sub rsp, 0x40
    mov r10, rcx
    mov ecx, 65001
    xor edx, edx
    mov r8, r10
    mov r9d, -1
    lea rax, [rel branch_ascii]
    mov [rsp+20h], rax
    mov dword [rsp+28h], 127
    mov qword [rsp+30h], 0
    mov qword [rsp+38h], 0
    call WideCharToMultiByte
    test eax, eax
    jnz .ok
    lea rcx, [rel m_branch]
    call fail_msg
.ok:
    add rsp, 0x40
    pop rbp
    ret

validate_branch:
    lea rsi, [rel branch_ascii]
    cmp byte [rsi], 0
    je .bad
    xor ecx, ecx
.l:
    mov al, [rsi+rcx]
    test al, al
    jz .dots
    cmp ecx, 63
    jae .bad
    cmp al, 'A'
    jb .d1
    cmp al, 'Z'
    jbe .okc
.d1:
    cmp al, 'a'
    jb .d2
    cmp al, 'z'
    jbe .okc
.d2:
    cmp al, '0'
    jb .d3
    cmp al, '9'
    jbe .okc
.d3:
    cmp al, '.'
    je .okc
    cmp al, '_'
    je .okc
    cmp al, '-'
    je .okc
    cmp al, '/'
    jne .bad
.okc:
    inc ecx
    jmp .l
.dots:
    xor ecx, ecx
.dl:
    mov al, [rsi+rcx]
    test al, al
    jz .yes
    cmp al, '.'
    jne .dn
    cmp byte [rsi+rcx+1], '.'
    je .bad
.dn:
    inc ecx
    jmp .dl
.yes:
    mov eax, 1
    ret
.bad:
    xor eax, eax
    ret

; rcx = wchar text. Writes text_utf8. eax = length, or 0 when empty.
parse_jot:
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    push r12
    sub rsp, 0x48
.sp0:
    cmp word [rcx], 32
    jne .hash
    add rcx, 2
    jmp .sp0
.hash:
    cmp word [rcx], '#'
    jne .pref
    add rcx, 2
    jmp .sp1
.pref:
    mov rsi, rcx
    lea rdx, [rel p_quote]
    mov r8d, 8
.pc:
    test r8d, r8d
    jz .haspre
    movzx eax, word [rdx]
    cmp ax, [rcx]
    jne .nopre
    add rdx, 2
    add rcx, 2
    dec r8d
    jmp .pc
.haspre:
    jmp .sp1
.nopre:
    mov rcx, rsi
.sp1:
    cmp word [rcx], 32
    jne .quote
    add rcx, 2
    jmp .sp1
.quote:
    cmp word [rcx], '"'
    jne .rest
    add rcx, 2
    mov rsi, rcx
    xor ebx, ebx
.fq:
    cmp word [rsi+rbx*2], 0
    je .unclosed
    cmp word [rsi+rbx*2], '"'
    je .gotq
    inc ebx
    cmp ebx, 8000
    jb .fq
.unclosed:
    lea rcx, [rel m_quote]
    call fail_msg
.gotq:
    mov r12, rsi
    jmp .conv
.rest:
    mov rsi, rcx
    xor ebx, ebx
.rl:
    cmp word [rsi+rbx*2], 0
    je .trim
    inc ebx
    cmp ebx, 8000
    jb .rl
    lea rcx, [rel m_long]
    call fail_msg
.trim:
    test ebx, ebx
    jz .empty
.tr:
    test ebx, ebx
    jz .empty
    mov eax, ebx
    dec eax
    cmp word [rsi+rax*2], 32
    jne .setr
    dec ebx
    jmp .tr
.setr:
    mov r12, rsi
.conv:
    test ebx, ebx
    jz .empty
    mov ecx, 65001
    xor edx, edx
    mov r8, r12
    mov r9d, ebx
    lea rax, [rel text_utf8]
    mov [rsp+20h], rax
    mov dword [rsp+28h], 16383
    mov qword [rsp+30h], 0
    mov qword [rsp+38h], 0
    call WideCharToMultiByte
    test eax, eax
    jnz .dec
    lea rcx, [rel m_long]
    call fail_msg
.dec:
    mov r8d, eax
    lea rsi, [rel text_utf8]
    xor ecx, ecx
    xor edx, edx
.ul:
    cmp ecx, r8d
    jae .udone
    mov al, [rsi+rcx]
    cmp al, '%'
    jne .ulit
    mov eax, ecx
    add eax, 2
    cmp eax, r8d
    jae .ulit
    mov r9b, [rsi+rcx+1]
    mov r10b, [rsi+rcx+2]
    cmp r9b, '0'
    jb .ulit
    cmp r9b, '9'
    jbe .n1
    cmp r9b, 'a'
    jb .n1a
    cmp r9b, 'f'
    ja .ulit
    sub r9b, 'a'-10
    jmp .n2
.n1a:
    cmp r9b, 'A'
    jb .ulit
    cmp r9b, 'F'
    ja .ulit
    sub r9b, 'A'-10
    jmp .n2
.n1:
    sub r9b, '0'
.n2:
    cmp r10b, '0'
    jb .ulit
    cmp r10b, '9'
    jbe .n3
    cmp r10b, 'a'
    jb .n3a
    cmp r10b, 'f'
    ja .ulit
    sub r10b, 'a'-10
    jmp .n4
.n3a:
    cmp r10b, 'A'
    jb .ulit
    cmp r10b, 'F'
    ja .ulit
    sub r10b, 'A'-10
    jmp .n4
.n3:
    sub r10b, '0'
.n4:
    mov al, r9b
    shl al, 4
    or al, r10b
    mov [rsi+rdx], al
    inc edx
    add ecx, 3
    jmp .ul
.ulit:
    mov al, [rsi+rcx]
    mov [rsi+rdx], al
    inc edx
    inc ecx
    jmp .ul
.udone:
    mov byte [rsi+rdx], 0
    movsxd rax, edx
    mov [rel text_len], rax
    mov eax, edx
    jmp .leave
.empty:
    xor eax, eax
.leave:
    add rsp, 0x48
    pop r12
    pop rsi
    pop rbx
    pop rbp
    ret

do_jot:
    push rbp
    mov rbp, rsp
    push rbx
    sub rsp, 0x28
    call load_token
    test eax, eax
    jnz .tok
    lea rcx, [rel m_token]
    call fail_msg
.tok:
    call build_path
    mov dword [rel retries], 2
.attempt:
    lea rcx, [rel w_get]
    lea rdx, [rel pathw]
    xor r8, r8
    xor r9, r9
    call http_req
    cmp eax, 200
    je .got
    mov ebx, eax
    jmp .status
.got:
    lea rcx, [rel k_sha]
    mov edx, 5
    call find_key
    test rax, rax
    jz .nosha
    mov rcx, rax
    call copy_sha
    test eax, eax
    jnz .gotsha
.nosha:
    lea rcx, [rel m_sha]
    call fail_msg
.gotsha:
    lea rcx, [rel k_content]
    mov edx, 9
    call find_key
    test rax, rax
    jnz .gotc
    lea rcx, [rel m_content]
    call fail_msg
.gotc:
    mov rcx, rax
    lea rdx, [rel b64buf]
    mov r8d, B64_MAX-1
    call unescape
    cmp eax, -1
    jne .dec
    lea rcx, [rel m_content]
    call fail_msg
.dec:
    mov ebx, eax
    lea rcx, [rel b64buf]
    mov edx, ebx
    lea r8, [rel filebuf]
    mov r9d, FILE_MAX
    call b64_decode
    cmp eax, -1
    jne .app
    lea rcx, [rel m_b64]
    call fail_msg
.app:
    movsxd rax, eax
    mov [rel file_len], rax
    call append_line
    test eax, eax
    jnz .enc
    lea rcx, [rel m_big]
    call fail_msg
.enc:
    lea rcx, [rel filebuf]
    mov rdx, [rel file_len]
    lea r8, [rel b64buf]
    mov r9d, B64_MAX
    call b64_encode
    cmp eax, -1
    jne .js
    lea rcx, [rel m_big]
    call fail_msg
.js:
    movsxd rax, eax
    mov [rel b64_len], rax
    call build_json
    test eax, eax
    jnz .put
    lea rcx, [rel m_big]
    call fail_msg
.put:
    lea rcx, [rel w_put]
    lea rdx, [rel pathw]
    lea r8, [rel body]
    mov r9, [rel body_len]
    call http_req
    cmp eax, 200
    je .ok
    cmp eax, 201
    je .ok
    cmp eax, 409
    jne .st
    dec dword [rel retries]
    jnz .attempt
.st:
    mov ebx, eax
.status:
    mov eax, ebx
    call fail_status
.ok:
    add rsp, 0x28
    pop rbx
    pop rbp
    ret

fail_status:
    push rbp
    mov rbp, rsp
    push rbx
    sub rsp, 0x38
    mov ebx, eax
    test ebx, ebx
    jnz .n0
    lea rcx, [rel m_req]
    call fail_msg
.n0:
    cmp ebx, 401
    jne .n1
    lea rcx, [rel m_auth]
    call fail_msg
.n1:
    cmp ebx, 404
    jne .n2
    lea rcx, [rel m_missing]
    call fail_msg
.n2:
    lea rdi, [rel msgbuf]
    lea rsi, [rel m_status]
.cp:
    mov al, [rsi]
    mov [rdi], al
    inc rsi
    inc rdi
    test al, al
    jnz .cp
    dec rdi
    mov eax, ebx
    mov ecx, 10
    lea rsi, [rsp+0x20]
    mov byte [rsi+12], 0
    lea rbx, [rsi+12]
.divl:
    xor edx, edx
    div ecx
    add dl, '0'
    dec rbx
    mov [rbx], dl
    test eax, eax
    jnz .divl
.cp2:
    mov al, [rbx]
    mov [rdi], al
    inc rbx
    inc rdi
    test al, al
    jnz .cp2
    dec rdi
    mov byte [rdi], 10
    mov byte [rdi+1], 0
    lea rcx, [rel msgbuf]
    call fail_msg

build_path:
    push rbp
    mov rbp, rsp
    push rdi
    push rsi
    sub rsp, 0x20
    lea rdi, [rel pathw]
    lea rsi, [rel path_prefix]
    call awcopy
    lea rsi, [rel branch_ascii]
    call awcopy
    add rsp, 0x20
    pop rsi
    pop rdi
    pop rbp
    ret

awcopy:
.l:
    movzx eax, byte [rsi]
    mov [rdi], ax
    test al, al
    jz .d
    add rdi, 2
    inc rsi
    jmp .l
.d:
    ret

load_token:
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    push rdi
    sub rsp, 0x28
    lea rdi, [rel token]
    mov ecx, 512
    xor eax, eax
    rep stosb
    lea rbx, [rel cred_targets]
.try:
    mov rcx, [rbx]
    test rcx, rcx
    jz .none
    mov edx, 1
    xor r8d, r8d
    lea r9, [rsp+20h]
    mov qword [rsp+20h], 0
    call CredReadW
    test eax, eax
    jz .next
    mov rsi, [rsp+20h]
    mov ecx, [rsi+32]
    cmp ecx, 1
    jb .free
    cmp ecx, 400
    ja .free
    mov rdx, [rsi+40]
    lea rdi, [rel token]
    xor eax, eax
.cpy:
    cmp eax, ecx
    jae .term
    mov r8b, [rdx+rax]
    mov [rdi+rax], r8b
    inc eax
    jmp .cpy
.term:
    mov byte [rdi+rax], 0
    lea rdx, [rel token]
    mov rcx, rdx
.tend:
    cmp byte [rcx], 0
    je .trim
    inc rcx
    jmp .tend
.trim:
    cmp rcx, rdx
    jbe .emptytok
    mov al, [rcx-1]
    cmp al, 10
    je .drop
    cmp al, 13
    je .drop
    cmp al, 32
    je .drop
    jmp .chk
.drop:
    dec rcx
    mov byte [rcx], 0
    jmp .trim
.chk:
    lea rcx, [rel token]
.chl:
    mov al, [rcx]
    test al, al
    jz .good
    cmp al, 0x21
    jb .emptytok
    cmp al, 0x7e
    ja .emptytok
    inc rcx
    jmp .chl
.good:
    mov rcx, rsi
    call CredFree
    mov eax, 1
    jmp .leave
.emptytok:
    mov byte [rel token], 0
.free:
    mov rcx, rsi
    call CredFree
.next:
    add rbx, 8
    jmp .try
.none:
    xor eax, eax
.leave:
    add rsp, 0x28
    pop rdi
    pop rsi
    pop rbx
    pop rbp
    ret

http_req:
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    push rdi
    push r12
    push r13
    push r14
    push r15
    sub rsp, 0x68
    mov r12, rcx
    mov r13, rdx
    mov r14, r8
    mov r15, r9
    xor ebx, ebx
    xor esi, esi
    xor edi, edi
    mov qword [rel resp_len], 0
    lea rcx, [rel w_agent]
    mov edx, 4
    xor r8d, r8d
    xor r9d, r9d
    mov qword [rsp+20h], 0
    call WinHttpOpen
    test rax, rax
    jz .fail
    mov rbx, rax
    mov rcx, rbx
    mov edx, 5000
    mov r8d, 10000
    mov r9d, 15000
    mov qword [rsp+20h], 20000
    call WinHttpSetTimeouts
    mov dword [rsp+40h], 0x2800
    mov rcx, rbx
    mov edx, 84
    lea r8, [rsp+40h]
    mov r9d, 4
    call WinHttpSetOption
    mov rcx, rbx
    lea rdx, [rel w_server]
    mov r8d, 443
    xor r9d, r9d
    call WinHttpConnect
    test rax, rax
    jz .fail
    mov rsi, rax
    mov rcx, rsi
    mov rdx, r12
    mov r8, r13
    xor r9d, r9d
    mov qword [rsp+20h], 0
    mov qword [rsp+28h], 0
    mov dword [rsp+30h], 0x00800000
    call WinHttpOpenRequest
    test rax, rax
    jz .fail
    mov rdi, rax
    call build_headers
    test eax, eax
    jz .fail
    mov rcx, rdi
    lea rdx, [rel hdr]
    mov r8d, -1
    mov r9d, 0x20000000
    call WinHttpAddRequestHeaders
    test eax, eax
    jz .fail
    mov rcx, rdi
    xor edx, edx
    xor r8d, r8d
    mov r9, r14
    mov rax, r15
    mov [rsp+20h], rax
    mov [rsp+28h], rax
    mov qword [rsp+30h], 0
    call WinHttpSendRequest
    test eax, eax
    jz .fail
    mov rcx, rdi
    xor edx, edx
    call WinHttpReceiveResponse
    test eax, eax
    jz .fail
    mov dword [rsp+40h], 0
    mov dword [rsp+44h], 4
    mov rcx, rdi
    mov edx, 0x20000013
    xor r8d, r8d
    lea r9, [rsp+40h]
    lea rax, [rsp+44h]
    mov [rsp+20h], rax
    mov qword [rsp+28h], 0
    call WinHttpQueryHeaders
    test eax, eax
    jz .fail
    mov r12d, [rsp+40h]
    xor r13, r13
.read:
    mov eax, RESP_MAX
    sub eax, r13d
    cmp eax, 1
    jl .fail
    mov dword [rsp+48h], 0
    mov rcx, rdi
    lea rdx, [rel resp]
    add rdx, r13
    mov r8d, eax
    lea r9, [rsp+48h]
    call WinHttpReadData
    test eax, eax
    jz .fail
    mov eax, [rsp+48h]
    test eax, eax
    jz .rdone
    add r13d, eax
    jmp .read
.rdone:
    mov [rel resp_len], r13
    cmp r13, RESP_MAX
    jae .fail
    lea rax, [rel resp]
    mov byte [rax+r13], 0
    mov eax, r12d
    jmp .close
.fail:
    xor eax, eax
.close:
    mov r12d, eax
    test rdi, rdi
    jz .c2
    mov rcx, rdi
    call WinHttpCloseHandle
.c2:
    test rsi, rsi
    jz .c3
    mov rcx, rsi
    call WinHttpCloseHandle
.c3:
    test rbx, rbx
    jz .c4
    mov rcx, rbx
    call WinHttpCloseHandle
.c4:
    mov eax, r12d
    add rsp, 0x68
    pop r15
    pop r14
    pop r13
    pop r12
    pop rdi
    pop rsi
    pop rbx
    pop rbp
    ret

build_headers:
    push rbp
    mov rbp, rsp
    push rdi
    push rsi
    sub rsp, 0x20
    cmp byte [rel token], 0
    jne .go
    xor eax, eax
    jmp .out
.go:
    lea rdi, [rel hdr]
    lea rsi, [rel h_auth]
    call awcopy
    lea rsi, [rel token]
    call awcopy
    lea rsi, [rel h_tail]
    call awcopy
    mov eax, 1
.out:
    add rsp, 0x20
    pop rsi
    pop rdi
    pop rbp
    ret

find_key:
    push rbx
    push rsi
    push rdi
    mov rsi, rcx
    mov rbx, rdx
    lea rdi, [rel resp]
    mov r8, [rel resp_len]
    xor r9, r9
.scan:
    cmp r9, r8
    jae .no
    mov r11, r9
    xor r10, r10
.cm:
    cmp r10, rbx
    jae .after
    lea rax, [r9+r10]
    cmp rax, r8
    jae .no
    mov al, [rdi+rax]
    cmp al, [rsi+r10]
    jne .adv
    inc r10
    jmp .cm
.adv:
    inc r9
    jmp .scan
.after:
    lea r9, [r9+rbx]
.sp:
    cmp r9, r8
    jae .resume
    mov al, [rdi+r9]
    cmp al, ' '
    je .spi
    cmp al, 9
    je .spi
    cmp al, 10
    je .spi
    cmp al, 13
    je .spi
    jmp .col
.spi:
    inc r9
    jmp .sp
.col:
    cmp al, ':'
    jne .resume
    inc r9
.sp2:
    cmp r9, r8
    jae .resume
    mov al, [rdi+r9]
    cmp al, ' '
    je .sp2i
    cmp al, 9
    je .sp2i
    cmp al, 10
    je .sp2i
    cmp al, 13
    je .sp2i
    jmp .qt
.sp2i:
    inc r9
    jmp .sp2
.qt:
    cmp al, '"'
    jne .resume
    inc r9
    lea rax, [rdi+r9]
    jmp .ret
.resume:
    lea r9, [r11+1]
    jmp .scan
.no:
    xor eax, eax
.ret:
    pop rdi
    pop rsi
    pop rbx
    ret

copy_sha:
    push rsi
    push rdi
    mov rsi, rcx
    lea rdi, [rel sha_buf]
    mov ecx, 40
.l:
    mov al, [rsi]
    cmp al, '0'
    jb .bad
    cmp al, '9'
    jbe .put
    cmp al, 'a'
    jb .up
    cmp al, 'f'
    jbe .put
.up:
    cmp al, 'A'
    jb .bad
    cmp al, 'F'
    ja .bad
.put:
    mov [rdi], al
    inc rsi
    inc rdi
    loop .l
    mov byte [rdi], 0
    mov eax, 1
    jmp .r
.bad:
    xor eax, eax
.r:
    pop rdi
    pop rsi
    ret

unescape:
    push rbx
    push rsi
    push rdi
    mov rsi, rcx
    mov rdi, rdx
    mov rbx, r8
    xor ecx, ecx
.l:
    mov al, [rsi]
    cmp al, '"'
    je .done
    test al, al
    jz .bad
    cmp al, 5Ch
    jne .lit
    inc rsi
    mov al, [rsi]
    test al, al
    jz .bad
    cmp al, 'n'
    jne .cr
    mov al, 10
    jmp .adv
.cr:
    cmp al, 'r'
    jne .tab
    mov al, 13
    jmp .adv
.tab:
    cmp al, 't'
    jne .sl
    mov al, 9
    jmp .adv
.sl:
    cmp al, 5Ch
    je .adv
    cmp al, '"'
    je .adv
    cmp al, '/'
    je .adv
    cmp al, 'u'
    jne .bad
    xor edx, edx
    mov r9d, 4
.hu:
    inc rsi
    mov r10b, [rsi]
    cmp r10b, '0'
    jb .bad
    cmp r10b, '9'
    jbe .hd
    cmp r10b, 'a'
    jb .huA
    cmp r10b, 'f'
    ja .bad
    sub r10b, 'a'-10
    jmp .hacc
.huA:
    cmp r10b, 'A'
    jb .bad
    cmp r10b, 'F'
    ja .bad
    sub r10b, 'A'-10
    jmp .hacc
.hd:
    sub r10b, '0'
.hacc:
    shl edx, 4
    movzx r10d, r10b
    or edx, r10d
    dec r9d
    jnz .hu
    cmp edx, 255
    ja .bad
    mov al, dl
.adv:
    inc rsi
    jmp .store
.lit:
    inc rsi
.store:
    cmp rcx, rbx
    jae .bad
    mov [rdi+rcx], al
    inc rcx
    jmp .l
.done:
    mov eax, ecx
    pop rdi
    pop rsi
    pop rbx
    ret
.bad:
    mov eax, -1
    pop rdi
    pop rsi
    pop rbx
    ret

b64_encode:
    push rbx
    push rsi
    push rdi
    mov rsi, rcx
    mov ebx, edx
    mov rdi, r8
    mov eax, ebx
    add eax, 2
    xor edx, edx
    mov ecx, 3
    div ecx
    shl eax, 2
    cmp eax, r9d
    jb .fit
    mov eax, -1
    jmp .ret
.fit:
    xor r10, r10
    lea r11, [rel alpha]
.loop:
    mov eax, ebx
    sub eax, r10d
    cmp eax, 3
    jl .tail
    movzx eax, byte [rsi+r10]
    shl eax, 16
    movzx edx, byte [rsi+r10+1]
    shl edx, 8
    or eax, edx
    movzx edx, byte [rsi+r10+2]
    or eax, edx
    mov ecx, eax
    shr ecx, 18
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov ecx, eax
    shr ecx, 12
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov ecx, eax
    shr ecx, 6
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov ecx, eax
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    add r10d, 3
    jmp .loop
.tail:
    mov eax, ebx
    sub eax, r10d
    cmp eax, 0
    je .done
    cmp eax, 1
    je .one
    movzx eax, byte [rsi+r10]
    shl eax, 16
    movzx edx, byte [rsi+r10+1]
    shl edx, 8
    or eax, edx
    mov ecx, eax
    shr ecx, 18
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov ecx, eax
    shr ecx, 12
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov ecx, eax
    shr ecx, 6
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov byte [rdi], '='
    inc rdi
    jmp .done
.one:
    movzx eax, byte [rsi+r10]
    shl eax, 16
    mov ecx, eax
    shr ecx, 18
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov ecx, eax
    shr ecx, 12
    and ecx, 63
    mov dl, [r11+rcx]
    mov [rdi], dl
    inc rdi
    mov byte [rdi], '='
    mov byte [rdi+1], '='
    add rdi, 2
.done:
    mov byte [rdi], 0
    mov rax, rdi
    sub rax, r8
.ret:
    pop rdi
    pop rsi
    pop rbx
    ret

b64_decode:
    push rbx
    push rsi
    push rdi
    push r12
    push r13
    push r14
    push r15
    mov rsi, rcx
    mov rbx, rdx
    mov rdi, r8
    mov r15, r9
    xor r12, r12
    xor r13, r13
    xor r14, r14
    xor edx, edx
    xor r8d, r8d
.l:
    cmp r12, rbx
    jae .end
    movzx eax, byte [rsi+r12]
    inc r12
    cmp al, 9
    je .l
    cmp al, 10
    je .l
    cmp al, 13
    je .l
    cmp al, ' '
    je .l
    cmp al, '='
    jne .val
    test r14, r14
    jz .bad
    cmp r8d, 2
    jae .bad
    inc r8d
    xor eax, eax
    jmp .take
.val:
    test r8d, r8d
    jnz .bad
    lea r9, [rel dtable]
    movzx ecx, al
    movzx eax, byte [r9+rcx]
    cmp al, 0xFF
    je .bad
.take:
    shl edx, 6
    or edx, eax
    inc r14
    cmp r14, 4
    jne .l
    mov eax, edx
    shr eax, 16
    and eax, 255
    cmp r13, r15
    jae .bad
    mov [rdi+r13], al
    inc r13
    cmp r8d, 2
    jae .reset
    mov eax, edx
    shr eax, 8
    and eax, 255
    cmp r13, r15
    jae .bad
    mov [rdi+r13], al
    inc r13
    cmp r8d, 1
    jae .reset
    mov eax, edx
    and eax, 255
    cmp r13, r15
    jae .bad
    mov [rdi+r13], al
    inc r13
.reset:
    xor r14, r14
    xor edx, edx
    xor r8d, r8d
    jmp .l
.end:
    test r14, r14
    jnz .bad
    mov eax, r13d
    jmp .out
.bad:
    mov eax, -1
.out:
    pop r15
    pop r14
    pop r13
    pop r12
    pop rdi
    pop rsi
    pop rbx
    ret

append_line:
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    push rdi
    sub rsp, 0x28
    mov byte [rel nl_cr], 0
    mov rcx, [rel file_len]
    lea rdi, [rel filebuf]
    xor eax, eax
.scan:
    cmp rax, rcx
    jae .before
    cmp byte [rdi+rax], 13
    jne .sn
    lea rdx, [rax+1]
    cmp rdx, rcx
    jae .sn
    cmp byte [rdi+rdx], 10
    jne .sn
    mov byte [rel nl_cr], 1
    jmp .before
.sn:
    inc rax
    jmp .scan
.before:
    test rcx, rcx
    jz .copy
    cmp byte [rdi+rcx-1], 10
    je .copy
    call add_nl
    test eax, eax
    jz .bad
.copy:
    mov rsi, [rel text_len]
    test rsi, rsi
    jz .bad
    mov rax, [rel file_len]
    add rax, rsi
    cmp rax, FILE_MAX
    jae .bad
    lea rdi, [rel filebuf]
    add rdi, [rel file_len]
    lea rsi, [rel text_utf8]
    mov rcx, [rel text_len]
    cld
    rep movsb
    mov rax, [rel file_len]
    add rax, [rel text_len]
    mov [rel file_len], rax
    lea rdi, [rel filebuf]
    cmp byte [rdi+rax-1], 10
    je .ok
    call add_nl
    test eax, eax
    jz .bad
.ok:
    mov eax, 1
    jmp .leave
.bad:
    xor eax, eax
.leave:
    add rsp, 0x28
    pop rdi
    pop rsi
    pop rbx
    pop rbp
    ret

add_nl:
    mov rax, [rel file_len]
    cmp byte [rel nl_cr], 0
    je .lf
    lea rdx, [rax+2]
    cmp rdx, FILE_MAX
    jae .bad
    lea r8, [rel filebuf]
    mov byte [r8+rax], 13
    mov byte [r8+rax+1], 10
    add qword [rel file_len], 2
    mov eax, 1
    ret
.lf:
    lea rdx, [rax+1]
    cmp rdx, FILE_MAX
    jae .bad
    lea r8, [rel filebuf]
    mov byte [r8+rax], 10
    inc qword [rel file_len]
    mov eax, 1
    ret
.bad:
    xor eax, eax
    ret

build_json:
    push rbp
    mov rbp, rsp
    sub rsp, 0x20
    mov qword [rel body_len], 0
    lea rcx, [rel j_pre]
    call sb_lit
    test eax, eax
    jz .bad
    lea rcx, [rel b64buf]
    mov rdx, [rel b64_len]
    call sb_bytes
    test eax, eax
    jz .bad
    lea rcx, [rel j_mid]
    call sb_lit
    test eax, eax
    jz .bad
    lea rcx, [rel sha_buf]
    mov edx, 40
    call sb_bytes
    test eax, eax
    jz .bad
    lea rcx, [rel j_br]
    call sb_lit
    test eax, eax
    jz .bad
    lea rcx, [rel branch_ascii]
    call sb_lit
    test eax, eax
    jz .bad
    lea rcx, [rel j_end]
    call sb_lit
    jmp .out
.bad:
    xor eax, eax
.out:
    add rsp, 0x20
    pop rbp
    ret

sb_lit:
    push rbp
    mov rbp, rsp
    push rbx
    sub rsp, 0x28
    mov rbx, rcx
    call strlen
    mov rcx, rbx
    mov rdx, rax
    call sb_bytes
    add rsp, 0x28
    pop rbx
    pop rbp
    ret

sb_bytes:
    mov r8, [rel body_len]
    xor eax, eax
.l:
    cmp rax, rdx
    jae .d
    mov r9, r8
    add r9, rax
    cmp r9, BODY_MAX
    jae .bad
    mov r10b, [rcx+rax]
    lea r11, [rel body]
    mov [r11+r9], r10b
    inc rax
    jmp .l
.d:
    add [rel body_len], rdx
    mov eax, 1
    ret
.bad:
    xor eax, eax
    ret

fail_msg:
    push rbp
    mov rbp, rsp
    sub rsp, 0x20
    call write_err
    call wipe_token
    mov ecx, 1
    call ExitProcess

write_out:
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    sub rsp, 0x30
    mov rbx, rcx
    call strlen
    mov rsi, rax
    mov ecx, -11
    call GetStdHandle
    cmp rax, -1
    je .done
    test rax, rax
    jz .done
    mov rcx, rax
    mov rdx, rbx
    mov r8, rsi
    lea r9, [rsp+28h]
    mov qword [rsp+20h], 0
    call WriteFile
.done:
    add rsp, 0x30
    pop rsi
    pop rbx
    pop rbp
    ret

write_err:
    push rbp
    mov rbp, rsp
    push rbx
    push rsi
    push rdi
    push r12
    sub rsp, 0x220
    mov rbx, rcx
    call strlen
    mov rsi, rax
    mov ecx, -12
    call GetStdHandle
    cmp rax, -1
    je .box
    test rax, rax
    jz .box
    mov r12, rax
    mov rcx, rax
    call GetFileType
    cmp eax, 1
    je .write
    cmp eax, 2
    je .write
    cmp eax, 3
    je .write
    jmp .box
.write:
    mov rcx, r12
    mov rdx, rbx
    mov r8, rsi
    lea r9, [rsp+200h]
    mov qword [rsp+20h], 0
    call WriteFile
    jmp .leave
.box:
    lea rdi, [rsp+40h]
    mov rcx, rbx
.widen:
    movzx eax, byte [rcx]
    mov [rdi], ax
    add rdi, 2
    inc rcx
    test al, al
    jnz .widen
    xor ecx, ecx
    lea rdx, [rsp+40h]
    lea r8, [rel w_title]
    mov r9d, 0x10
    call MessageBoxW
.leave:
    add rsp, 0x220
    pop r12
    pop rdi
    pop rsi
    pop rbx
    pop rbp
    ret

strlen:
    xor eax, eax
.l:
    cmp byte [rcx+rax], 0
    je .d
    inc eax
    jmp .l
.d:
    ret

wipe_token:
    push rdi
    lea rdi, [rel token]
    mov ecx, 512
    xor eax, eax
    cld
    rep stosb
    pop rdi
    ret
