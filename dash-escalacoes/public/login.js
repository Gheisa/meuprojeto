const e = new URLSearchParams(location.search).get('e');
document.getElementById('msg').textContent = e === 'senha' ? 'Senha incorreta.' : e === 'bloqueado' ? 'Muitas tentativas. Aguarde 15 minutos.' : '';
