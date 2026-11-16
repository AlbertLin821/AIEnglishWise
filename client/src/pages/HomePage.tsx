import React from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, Users } from 'lucide-react';
import Layout from '../components/Layout';
import { useStudentLocale } from '../i18n/StudentLocaleContext';
import { PLATFORM_NAME } from '../brand';

const HomePage: React.FC = () => {
  const teacherData = localStorage.getItem('teacher');
  const teacher = teacherData ? JSON.parse(teacherData) : null;
  const { locale, t } = useStudentLocale();

  return (
    <Layout
      footer={(
        <section className="site-footer__team" aria-labelledby="home-development-team-title">
          <h2 id="home-development-team-title">研發團隊</h2>
          <ul lang="en">
            <li>
              <strong>Dr.Chih-Chung Lin</strong>
              <span>Department of English, National Kaohsiung University of Science and Technology</span>
            </li>
            <li>
              <strong>Mr. Tsu-Hsuan Lin</strong>
              <span>Department of Management Information Systems, National Chiayi University</span>
            </li>
            <li>
              <strong>Mr. Yi-Chen Hsu</strong>
              <span>Department of Management Information Systems, National Chiayi University</span>
            </li>
            <li>
              <strong>Mr. Chi-Kay Tang</strong>
              <span>Department of Management Information Systems, National Chiayi University</span>
            </li>
          </ul>
        </section>
      )}
    >
      <div className="text-center mt-3xl mb-3xl px-sm">
        <img className="home-brand-seal mb-lg" src="/favicon.svg" alt={`${PLATFORM_NAME} logo`} width={108} height={108} />
        <h1 className="mb-2xl home-hero-title">
          {PLATFORM_NAME}
        </h1>
        <p className="home-lab-affiliation" lang="zh-Hant">
          國立高雄科技大學應用英語系 HALL 實驗室
        </p>
        <div className="home-role-cards">
          <Link to="/student/login" className="card text-center home-role-card">
            <div className="mb-lg flex justify-center text-primary">
              <GraduationCap size={56} className="home-role-icon" aria-hidden="true" />
            </div>
            {locale === 'en' ? (
              <h3 className="mb-sm" lang="en">
                STUDENT
                <span className="text-secondary text-base font-normal" lang="zh-Hant" style={{ display: 'block', marginTop: 'var(--space-xs)' }}>
                  學生
                </span>
              </h3>
            ) : (
              <h3 className="mb-sm" lang="zh-Hant">
                學生
                <span className="text-secondary text-base font-normal" lang="en" style={{ display: 'block', marginTop: 'var(--space-xs)' }}>
                  STUDENT
                </span>
              </h3>
            )}
            <span className="btn btn-primary w-full">{t('home.studentCta')}</span>
          </Link>
          <Link
            to={teacher ? '/teacher/overview' : '/teacher/login'}
            className="card text-center home-role-card"
          >
            <div className="mb-lg flex justify-center text-secondary">
              <Users size={56} className="home-role-icon" aria-hidden="true" />
            </div>
            {locale === 'en' ? (
              <h3 className="mb-sm" lang="en">
                TEACHER / ADMIN
                <span className="text-secondary text-base font-normal" lang="zh-Hant" style={{ display: 'block', marginTop: 'var(--space-xs)' }}>
                  老師 / 管理端
                </span>
              </h3>
            ) : (
              <h3 className="mb-sm" lang="zh-Hant">
                老師
                <span className="text-secondary text-base font-normal" lang="en" style={{ display: 'block', marginTop: 'var(--space-xs)' }}>
                  TEACHER / ADMIN
                </span>
              </h3>
            )}
            <span className="btn btn-secondary w-full">{teacher ? t('home.teacherCtaEnter') : t('home.teacherCtaLogin')}</span>
          </Link>
        </div>
      </div>
    </Layout>
  );
};

export default HomePage;
