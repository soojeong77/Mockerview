
    class PrivateMessageWebsocket {

    constructor(currentUserName, onMessageReceived){
        this.currentUserName = currentUserName,
        this.onMessageReceived = onMessageReceived,
        this.stompClient = null;
        this.connected = false;
    }

    

    getTokenFromCookie(){
        const cookies = document.cookie.split(';');
        for(let cookie of cookies){
            const [name, value] = cookie.trim().split('=');
            if(name === 'Authorization') return value;
        }

        return null;
    }

    connect(){

        const token = this.getTokenFromCookie();
        if(!token){
            console.error('❌ 토큰 없음. 1:1 채팅 연결 실패.');
            return;
        }

        const socket = new SockJS("/ws");
        this.stompClient = Stomp.over(socket);
        this.stompClient.debug = null;

        this.stompClient.connect({}, (frame)=> {
            console.log("✅ [PrivateMessage] STOMP 연결 성공");
            this.connected = true;
            this.subscribePrivateQueue();
        }, (error)=> {
            console.error("❌ [PrivateMessage] WebSocket 연결 실패:", error);
            this.connect = false;
        });
    }

    subscribePrivateQueue(){

        this.stompClient.subscribe('/user/queue/messages', (message) => {
            console.log('✉️ [PrivateChat] 개인 메시지 수신');
            const privateMessage = JSON.parse(message.body);
            if(typeof this.onMessageReceived === 'function'){
                this.onMessageReceived(privateMessage);
            }
        });

        console.log('✅ [PrivateMessage] 개인 큐 구독 완료: /user/queue/messages');
    }

    sendPrivateMessage(receiverUsername, content){
        if(!this.connected){
            console.error('❌ [PrivateMessage] 연결 안 됨. 메시지 전송 불가.')
            return;
        };

        const messagePayload = JSON.stringify({
            receiverUsername: receiverUsername,
            content: content
        });

        this.stompClient.send("/app/private/message", {}, messagePayload);
    }
}

window.currentChatPartner = null;
window.privateMessageWsClient = null;



function handleReceivedMessage(message){
    console.log(`[채팅 위젯] 새 메시지: ${message.senderUsername} -> ${message.content}`);

    if(message.senderUsername === window.currentChatPartner || message.receiverUsername === window.currentChatPartner){

        displayMessageInHistory(message);
    }else{
        // 현재 열려있는 채팅방이 아니라면, 읽지않은 메시지 수를 업데이트하는 로직
        // updateUnreadCount();
    }

    //displayMessageInWidget(message.senderUsername, message.content, message.sentAt);

}

async function fetchMessageHistory(targetUsername){

    const API_BASE_URL = 'http://localhost:8080';
    const API_URL      = `${API_BASE_URL}/api/private/messages/${encodeURIComponent(targetUsername)}`;

    const token = PrivateMessageWebsocket.prototype.getTokenFromCookie();

    if(!token){
        console.error('❌ 토큰이 없어 메시지 내역을 불러올 수 없습니다.');
        return;
    }

    try {
        const response = await fetch(API_URL, {

            method: 'GET',
            credentials: 'include'
        });

        if(!response.ok){
            throw new Error(`메시지 내역 로딩 실패 : HTTP ${response.status}`);
        }

        const history = await response.json();
        console.log(`✅ ${targetUsername}과의 메시지 내역 ${history.length}개 조회`);
        return history;        
        
    }catch(error){
        console.error('❌ 메시지 내역 조회 중 네트워크 오류 발생:', error);
        throw error;
    }
}

async function openMessageWindow(targetUsername){

    const chatHeader = document.getElementById('chat-header').querySelector('h4');
    const messageHistory = document.getElementById('message-history');
    const sendBtn = document.getElementById('send-btn');
    
    messageHistory.innerHTML = '';

    chatHeader.textContent = `${targetUsername}과 대화중`;
    
    window.currentChatPartner = targetUsername;
    sendBtn.disabled = false;

    try{
        const history = await fetchMessageHistory(targetUsername);

        history.forEach(msg => displayMessageInHistory(msg));

        messageHistory.scrollTop = messageHistory.scrollHeight;

    }catch(error){
        console.error('채팅방 열기 중 오류 발생:', error);

        messageHistory.innerHTML = '<div class="error-message">메시지 내역을 불러오는데 실패했습니다.</div>';
    }

    //clearMessageDisplay();

    //messageHistory.forEach(msg => {
        // ui에 메시지 표시하는 실제 로직
    //    displayMessageInWidget(msg.senderUsername, msg.content, msg.sentAt);
    //});

    if(!window.privateMessageWsClient.connected){
        window.privateMessageWsClient.connect();
    }

}

function displayMessageInHistory(message){

    const messageHistory = document.getElementById('message-history');
    const myUsername     = getCurrentUsername();

    const isMe = message.senderUsername === myUsername;

    const messageElement = document.createElement('div');
    messageElement.className = isMe ? 'message-bubble my-message' : 'message-bubble their-message';

    const senderName = isMe ? '나' : message.senderUsername;
    const time = new Date(message.sentAt).toLocaleTimeString('ko-KR', {hour: '2-digit', minute: '2-digit'});
    messageElement.innerHTML = `
        <span class="sender-name">${senderName}</span>
        <div class="message-content">${message.content}</div>
        <span class="message-item">${time}</span>
    `

    messageHistory.appendChild(messageElement);

    messageHistory.scrollTop = messageHistory.scrollHeight;

}

function setupMessageEvents(){
    const sendBtn = document.getElementById('send-btn');
    const messageInput  = document.getElementById('message-input');

    const handleSendMessage = () => {
        const content = messageInput.value.trim();
        const receiverUsername = window.currentChatPartner;
        
        if(content && receiverUsername && window.privateMessageWsClient){

            window.privateMessageWsClient.sendPrivateMessage(receiverUsername, content);

            const sentMessage = {
                senderUsername: getCurrentUsername(),
                content: content,
                sentAt: new Date().toISOString()
            };

            displayMessageInHistory(sentMessage);

            messageInput.value = '';
        }
    };

    sendBtn.addEventListener('click', handleSendMessage);
    messageInput.addEventListener('keypress', (e)=>{

        if(e.key === 'Enter' && !e.shiftKey){

            e.preventDefault();
            handleSendMessage();
        }
    });

    sendBtn.disabled = true;
    
}

function searchAndDisplayUsers(keyword){

    if(keyword.length < 2){
        document.getElementById('search-results').innerHTML = '';
        return;
    }

    fetch(`/api/users/search?q=${encodeURIComponent(keyword)}`)
        .then(response => response.json())
        .then(users => {
            const resultsContainer = document.getElementById('search-results');
            resultsContainer.innerHTML = '';

            users.forEach(user => {
                
                const userItem = document.createElement('div');
                userItem.className = 'user-search-item';
                userItem.innerText = `${user.name} (${user.username})`; 

                userItem.onclick = () => startPrivateChat(user.name, user.username);

                resultsContainer.appendChild(userItem);
            });
        })
        .catch(error => console.error('유저 검색 실패:', error));
}

function debounce(func, delay){
    let timeout;
    return function(...args){
        clearTimeout(timeout);
        timeout = setTimeout(()=> func.apply(this, args), delay);
    }
}

function setupSearchHandler(){
    const searchInput = document.getElementById('candidate-search');

    searchInput.addEventListener('input', debounce(handleSearchInput, 300));
}

function handleSearchInput(event){
    const query = event.target.value.trim();
    if(query.length > 1){
        fetchSearchUsers(query);
    }else{
        const candidateList = document.getElementById('candidate-list');
        candidateList.innerHTML = '';
    }
}

async function fetchSearchUsers(query){

    const API_BASE_URL = 'http://localhost:8080';
    const API_URL = `${API_BASE_URL}/api/users/search?q=${encodeURIComponent(query)}`;
    const token = PrivateMessageWebsocket.prototype.getTokenFromCookie();

    if(!token){
        console.error('인증 토큰이 없습니다. 검색 실패');
        return;
    }

    try {
        const response = await fetch(API_URL, {
            method: 'GET',
            headers: {
                'Content-Type':'application/json'
            }
        });

        if(!response.ok){
            throw new Error(`HTTP 에러 : ${response.status}`);
        }

        const users = await response.json();

        handleSearchResults(users);

    }catch(error){
        console.error('사용자 검색 실패', error);
    }

}

function handleSearchResults(users){
    
    const candidateList = document.getElementById('candidate-list');
    candidateList.innerHTML = '';

    if(users.length === 0){
        candidateList.innerHTML = '<li class="no-result">검색 결과가 없습니다.</li>';
        return;
    }

    users.forEach(user => {
        const item = createCandidateItem(user);
        candidateList.appendChild(item);
    });
}

function createCandidateItem(user){

    const listItem = document.createElement('li');

    listItem.className = 'candidate-item';
    listItem.setAttribute('data-username', user.username);

    listItem.innerHTML = `
        <span class="name">${user.name} (${user.username})</span>
        <span class="status online">●</span><span class="badge hidden">0</span>
    `;

    listItem.addEventListener('click', handleCandidateClick);

    return listItem;
}

function handleCandidateClick(event){

    const listItem = event.currentTarget;

    const targetUsername = listItem.getAttribute('data-username');

    if(targetUsername){

        console.log(`[클릭] ${targetUsername}와의 채팅방을 엽니다.`);

        window.currentChatPartner = targetUsername;
    }

    openMessageWindow(targetUsername);
}


function startPrivateChat(targetname, targetusername){

    console.log(`💬 ${targetname} (${targetusername})와 대화 시작.`);

    document.getElementById('chat-widget').style.display = 'block';

    window.currentChatPartnerId = targetname;
    window.currentChatPartnerName = targetusername;

    //    (선택적) 이전에 주고받은 메시지 목록을 서버 REST API로 불러와 표시
    //    fetch(`/api/messages/${targetUserId}`).then(...)
}

function setupWidgetToggle(){

    const toggleBtn = document.getElementById('chat-toggle-btn');
    const container = document.getElementById('chat-widget-container');
    const closexBtn = document.querySelector('.close-x-btn');

    if(!toggleBtn || !container){
        console.error("채팅 위젯의 HTML 요소를 찾을 수 없습니다.");
        return;
    }

    toggleBtn.addEventListener('click', ()=>{

        const isActive = container.classList.toggle('active');

        if(isActive){
            toggleBtn.classList.add('hidden-by-widget');
        }else{
            toggleBtn.classList.remove('hidden-by-widget');
        }
        
    });

    const chatHeader = document.getElementById('chat-header');

    if(chatHeader){
        chatHeader.addEventListener('click', ()=>{
            if(container.classList.contains('active')){
                container.classList.remove('active');
                toggleBtn.classList.remove('hidden-by-widget');
            }
        });
    }

    closexBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        container.classList.remove('active');
        toggleBtn.classList.remove('hidden-by-widget');
    });

}

function getCurrentUsername(){

    const hiddenInputField = document.getElementById('current-user-username-data');

    if(hiddenInputField && hiddenInputField.dataset.username){

        return hiddenInputField.dataset.username;
    }

    return null;
}

document.addEventListener('DOMContentLoaded', ()=>{
      
    const myUsername = getCurrentUsername(); // 받아와야함

    if(myUsername){
        window.privateMessageWsClient = new PrivateMessageWebsocket(myUsername, handleReceivedMessage);

        window.privateMessageWsClient.connect();

        setupSearchHandler();

        setupWidgetToggle();

        setupMessageEvents();
    }else{

        console.warn("사용자 정보 없음. 채팅 위젯을 비활성화합니다.");

    }
});

