import { useNavigate } from 'react-router-dom';
import { ClickSoundButton } from '../components/ClickSoundButton';
import { localBalanceAvailable } from '../utils/localBalance';

export function ArenaMenu() {
  const navigate = useNavigate();
  return (
    <main className="woodland-screen woodland-menu">
      <header className="woodland-menu__toolbar">
        <ClickSoundButton title="Back" action={() => navigate('/')} className="woodland-button" />
      </header>
      <div className="woodland-menu__body">
        <h1 className="woodland-menu__title woodland-heading">Arena</h1>
        <nav className="woodland-menu__actions" aria-label="Arena">
          <ClickSoundButton title="Library" action={() => navigate('/arena/library')} className="woodland-button woodland-button--primary" />
          <ClickSoundButton title="Bestiary" action={() => navigate('/arena/bestiary')} className="woodland-button" />
          {localBalanceAvailable() && <ClickSoundButton title="Balance" action={() => navigate('/arena/balance')} className="woodland-button" />}
        </nav>
      </div>
    </main>
  );
}
