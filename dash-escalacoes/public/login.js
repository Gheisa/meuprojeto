const e = new URLSearchParams(location.search).get('e');
document.getElementById('msg').textContent = e === 'senha' ? 'Usuário ou senha incorretos.' : e === 'bloqueado' ? 'Muitas tentativas. Aguarde 15 minutos.' : '';
